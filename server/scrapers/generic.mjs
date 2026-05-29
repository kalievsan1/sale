import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { runInNewContext } from 'node:vm'

const BOT_UA = 'DealHunterAstanaBot/0.1 (+local development; respects robots.txt)'
const TIMEOUT_MS = 12_000
const MINPRICE_API = 'https://backend.minprice.kz/api'
const ASTANA_CITY_ID = 2
const execFileAsync = promisify(execFile)
const robotsCache = new Map()
const astykzhanCookieJar = new Map()

const minpriceStoreMap = {
  airbafresh: 'airba-fresh',
  arbuz: 'arbuz',
  astore: 'a-store',
  galmart: 'galmart',
  mgo: 'magnumgo',
  small: 'small',
  spar: 'spar',
  toimart: 'toimart',
  'wolt-market': 'wolt-market',
}

export async function scrapeSource(store) {
  if (store.scrapeStrategy === 'minprice-api') {
    return scrapeMinprice(store)
  }

  if (store.scrapeStrategy === 'fixprice-html') {
    return scrapeFixPrice(store)
  }

  if (store.id === 'astykzhan') {
    return scrapeAstykzhan(store)
  }

  if (!store.sourceUrl || store.scrapeStrategy === 'manual') {
    return {
      storeId: store.id,
      status: 'skipped',
      reason: 'manual-source',
      products: [],
    }
  }

  const url = new URL(store.sourceUrl)
  const allowed = await isRobotsAllowed(url)
  if (!allowed) {
    return {
      storeId: store.id,
      status: 'blocked',
      reason: 'robots-disallow',
      products: [],
    }
  }

  const html = await fetchText(url)
  const products =
    store.id === 'wolt-market'
      ? extractWoltProductsFromHtml(html, store)
      : extractProductsFromHtml(html, store)

  return {
    storeId: store.id,
    status: products.length > 0 ? 'ok' : 'empty',
    reason: products.length > 0 ? undefined : 'no-public-products',
    products,
  }
}

async function scrapeMinprice(store) {
  const productsUrl = new URL('/api/products/', MINPRICE_API)
  const allowed = await isRobotsAllowed(productsUrl)
  if (!allowed) {
    return {
      storeId: store.id,
      status: 'blocked',
      reason: 'robots-disallow',
      products: [],
    }
  }

  const guestUuid = await initMinpriceSession()
  const maxPages = parseMaxPages(process.env.MINPRICE_MAX_PAGES ?? '24')
  const ordering = process.env.MINPRICE_ORDERING ?? '-updated_at'
  const dealPages = parseMaxPages(process.env.MINPRICE_DEAL_PAGES ?? '6')
  const products = []
  const results = []
  let page = 1
  let next = true

  while (next && (maxPages === Infinity || page <= maxPages)) {
    const payload = await fetchMinpriceJson(
      `/products/?city_id=${ASTANA_CITY_ID}&ordering=${encodeURIComponent(ordering)}&page=${page}`,
      guestUuid,
    )
    results.push({
      endpoint: 'products',
      page,
      count: Array.isArray(payload.results) ? payload.results.length : 0,
    })
    products.push(...normalizeMinpriceProducts(payload.results ?? []))
    next = Boolean(payload.next)
    page += 1
    await sleep(450)
  }

  for (const endpoint of ['best-deals', 'discounts']) {
    for (let dealPage = 1; dealPage <= dealPages; dealPage += 1) {
      const payload = await fetchMinpriceJson(`/${endpoint}/?city_id=${ASTANA_CITY_ID}&page=${dealPage}`, guestUuid)
      const items = payload.results ?? payload.deals ?? []
      results.push({
        endpoint,
        page: dealPage,
        count: Array.isArray(items) ? items.length : 0,
      })
      products.push(...normalizeMinpriceProducts(items))
      if (!payload.next) {
        break
      }
      await sleep(450)
    }
  }

  return {
    storeId: store.id,
    status: products.length > 0 ? 'ok' : 'empty',
    reason: products.length > 0 ? undefined : 'no-astana-offers',
    pages: results,
    products: dedupeProducts(products),
  }
}

async function initMinpriceSession() {
  const payload = await fetchMinpriceJson('/session/init/')
  if (!payload.guest_uuid) {
    throw new Error('minprice session has no guest_uuid')
  }
  return payload.guest_uuid
}

async function fetchMinpriceJson(path, guestUuid) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const response = await fetch(`${MINPRICE_API}${path}`, {
      headers: {
        accept: 'application/json',
        'user-agent': BOT_UA,
        ...(guestUuid
          ? {
              'x-guest-uuid': guestUuid,
              'x-platform': 'web',
            }
          : {}),
      },
      signal: controller.signal,
    })

    if (!response.ok) {
      throw new Error(`minprice HTTP ${response.status}`)
    }

    return response.json()
  } finally {
    clearTimeout(timeout)
  }
}

async function scrapeFixPrice(store) {
  const categoryPaths = await getFixPriceCategoryPaths(store)
  const maxPages = parseMaxPages(process.env.FIXPRICE_MAX_PAGES ?? '4')
  const products = []
  const pages = []

  for (const path of categoryPaths) {
    let page = 1
    let totalPages = 1

    while (page <= totalPages && (maxPages === Infinity || page <= maxPages)) {
      const url = new URL(`/ru/catalog/${path}`, store.baseUrl)
      if (page > 1) {
        url.searchParams.set('page', String(page))
      }

      const allowed = await isRobotsAllowed(url)
      if (!allowed) {
        pages.push({ path, page, status: 'blocked' })
        break
      }

      const html = await fetchText(url)
      const catalogPage = extractFixPriceCatalogFromHtml(html, store)
      products.push(...catalogPage.products)
      totalPages = catalogPage.pages || totalPages
      pages.push({
        path,
        page,
        status: catalogPage.products.length > 0 ? 'ok' : 'empty',
        count: catalogPage.products.length,
        totalPages,
        productsCount: catalogPage.productsCount,
      })

      if (catalogPage.products.length === 0) {
        break
      }

      page += 1
      await sleep(550)
    }
  }

  return {
    storeId: store.id,
    status: products.length > 0 ? 'ok' : 'empty',
    reason: products.length > 0 ? undefined : 'no-nuxt-products',
    pages,
    products: dedupeProducts(products),
  }
}

async function scrapeAstykzhan(store) {
  const categoryPaths = await getAstykzhanCategoryPaths(store)
  const concurrency = parsePositiveInteger(process.env.ASTYKZHAN_CONCURRENCY, 3, 1, 5)
  const products = []
  const pages = []

  for (let index = 0; index < categoryPaths.length; index += concurrency) {
    const chunk = categoryPaths.slice(index, index + concurrency)
    const results = await Promise.all(chunk.map((path) => scrapeAstykzhanCategory(store, path)))

    for (const result of results) {
      pages.push(result.page)
      products.push(...result.products)
    }

    await sleep(450)
  }

  return {
    storeId: store.id,
    status: products.length > 0 ? 'ok' : 'empty',
    reason: products.length > 0 ? undefined : 'no-category-products',
    pages,
    products: dedupeProducts(products),
  }
}

async function scrapeAstykzhanCategory(store, path) {
  const url = new URL(`/catalog/${path}/`, store.baseUrl)
  const allowed = await isRobotsAllowed(url)
  if (!allowed) {
    return {
      page: { path, status: 'blocked', count: 0 },
      products: [],
    }
  }

  const html = await fetchText(url)
  const category = extractAstykzhanCategoryTitle(html, path)
  const products = extractAstykzhanProductsFromHtml(html, store, category)

  return {
    page: {
      path,
      status: products.length > 0 ? 'ok' : 'empty',
      count: products.length,
      category,
    },
    products,
  }
}

async function getAstykzhanCategoryPaths(store) {
  const configuredPaths = (process.env.ASTYKZHAN_CATEGORIES ?? '')
    .split(',')
    .map((item) => cleanCatalogPath(item))
    .filter(Boolean)

  if (configuredPaths.length > 0) {
    return configuredPaths
  }

  const url = new URL('/catalog/', store.baseUrl)
  const allowed = await isRobotsAllowed(url)
  if (!allowed) {
    return []
  }

  const html = await fetchText(url)
  const paths = extractAstykzhanCategoryPaths(html)
  const categoryMode = process.env.ASTYKZHAN_CATEGORY_MODE ?? 'leaf'
  const selectedPaths =
    categoryMode === 'all'
      ? paths
      : categoryMode === 'top'
        ? paths.filter((path) => path === 'sales' || path.split('/').length === 1)
        : paths.filter((path) => !paths.some((candidate) => candidate !== path && candidate.startsWith(`${path}/`)))
  const limit = parseMaxPages(process.env.ASTYKZHAN_MAX_CATEGORIES ?? 'all')

  return selectedPaths.slice(0, limit === Infinity ? selectedPaths.length : limit)
}

async function getFixPriceCategoryPaths(store) {
  const configuredPaths = (process.env.FIXPRICE_CATEGORIES ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)

  if (configuredPaths.length > 0) {
    return configuredPaths
  }

  const url = new URL('/ru/catalog', store.baseUrl)
  const allowed = await isRobotsAllowed(url)
  if (!allowed) {
    return []
  }

  const html = await fetchText(url)
  const paths = extractFixPriceCategoryPaths(html)
  const categoryMode = process.env.FIXPRICE_CATEGORY_MODE ?? 'top'
  const selectedPaths =
    categoryMode === 'all' ? paths : paths.filter((path) => path.split('/').length === 1)
  const limit = parseMaxPages(process.env.FIXPRICE_MAX_CATEGORIES ?? '24')

  return selectedPaths.slice(0, limit === Infinity ? selectedPaths.length : limit)
}

async function fetchText(url) {
  if (url.hostname === 'astykzhan.kz') {
    try {
      return await fetchAstykzhanText(url)
    } catch {
      return fetchTextViaPowerShell(url)
    }
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const response = await fetch(url, {
      headers: {
        'user-agent': BOT_UA,
        accept: 'text/html,application/xhtml+xml',
      },
      signal: controller.signal,
    })

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }

    return response.text()
  } catch (error) {
    if (url.hostname === 'astykzhan.kz') {
      return fetchTextViaPowerShell(url)
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

async function fetchAstykzhanText(url) {
  let currentUrl = new URL(url)

  for (let redirect = 0; redirect < 6; redirect += 1) {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS)

    try {
      const cookie = formatCookieHeader(astykzhanCookieJar)
      const response = await fetch(currentUrl, {
        redirect: 'manual',
        headers: {
          'user-agent': 'Mozilla/5.0',
          accept: 'text/html,application/xhtml+xml',
          'accept-language': 'ru-RU,ru;q=0.9',
          ...(cookie ? { cookie } : {}),
        },
        signal: controller.signal,
      })

      rememberCookies(response.headers, astykzhanCookieJar)

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location')
        if (!location) {
          throw new Error(`Astykzhan redirect without location ${response.status}`)
        }
        currentUrl = new URL(location, currentUrl)
        continue
      }

      if (!response.ok) {
        throw new Error(`Astykzhan HTTP ${response.status}`)
      }

      return response.text()
    } finally {
      clearTimeout(timeout)
    }
  }

  throw new Error('Astykzhan redirect limit exceeded')
}

async function fetchTextViaPowerShell(url) {
  const { stdout } = await execFileAsync(
    'powershell',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      "$ProgressPreference='SilentlyContinue'; $response = Invoke-WebRequest -Uri $env:DEAL_HUNTER_FETCH_URL -Headers @{ 'User-Agent'='Mozilla/5.0'; 'Accept-Language'='ru-RU,ru;q=0.9' } -MaximumRedirection 5; [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($response.Content))",
    ],
    {
      env: {
        ...process.env,
        DEAL_HUNTER_FETCH_URL: url.toString(),
      },
      maxBuffer: 12 * 1024 * 1024,
      timeout: TIMEOUT_MS + 8_000,
      windowsHide: true,
    },
  )

  return Buffer.from(stdout.replace(/\s/g, ''), 'base64').toString('utf8')
}

async function isRobotsAllowed(url) {
  const robotsUrl = new URL('/robots.txt', url.origin)

  try {
    let text = robotsCache.get(url.origin)
    if (!text) {
      text = await fetchText(robotsUrl)
      robotsCache.set(url.origin, text)
    }
    return parseRobots(text, url.pathname)
  } catch {
    return true
  }
}

function parseRobots(text, pathname) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*/, '').trim())
    .filter(Boolean)

  let active = false
  const disallow = []

  for (const line of lines) {
    const [rawKey, ...rawValue] = line.split(':')
    const key = rawKey?.trim().toLowerCase()
    const value = rawValue.join(':').trim()

    if (key === 'user-agent') {
      active = value === '*' || value.toLowerCase().includes('dealhunter')
      continue
    }

    if (active && key === 'disallow' && value) {
      disallow.push(value)
    }
  }

  return !disallow.some((rule) => pathname.startsWith(rule))
}

function extractProductsFromHtml(html, store) {
  const blocks = extractJsonLdBlocks(html)
  const products = blocks.flatMap((block) => collectProducts(block))

  return products
    .map((item, index) => normalizeProduct(item, store, index))
    .filter(Boolean)
    .slice(0, 80)
}

function extractWoltProductsFromHtml(html, store) {
  const blocks = extractApplicationJsonBlocks(html)
  const products = blocks.flatMap((block) => collectWoltItems(block))
  const unique = new Map()

  for (const item of products) {
    if (!unique.has(item.id)) {
      unique.set(item.id, normalizeWoltProduct(item, store))
    }
  }

  return [...unique.values()].filter(Boolean).slice(0, 120)
}

function extractFixPriceCatalogFromHtml(html, store) {
  const nuxt = extractNuxtState(html)
  const catalogState = nuxt?.fetch?.['data-v-353c1c8f:0']
  const categoryTitle = catalogState?.initCategoryData?.currentCategory?.title ?? 'FixPrice'
  const products = Array.isArray(catalogState?.products) ? catalogState.products : []

  return {
    products: products.map((item) => normalizeFixPriceProduct(item, store, categoryTitle)).filter(Boolean),
    pages: Number(catalogState?.pages) || 1,
    productsCount: Number(catalogState?.productsCount) || products.length,
  }
}

function extractFixPriceCategoryPaths(html) {
  const paths = new Set()
  const pattern = /href=["']\/ru\/catalog\/([^"?#']+)/g
  let match = pattern.exec(html)

  while (match) {
    const path = decodeHtml(match[1]).replace(/^\/+|\/+$/g, '')
    if (path && !path.includes('%') && !path.includes('products/')) {
      paths.add(path)
    }
    match = pattern.exec(html)
  }

  return [...paths].sort()
}

function extractAstykzhanCategoryPaths(html) {
  const paths = new Set()
  const pattern = /href=["']\/catalog\/([^"?#']+)/g
  let match = pattern.exec(html)

  while (match) {
    const path = cleanCatalogPath(match[1])
    if (path && !path.includes('.')) {
      paths.add(path)
    }
    match = pattern.exec(html)
  }

  return [...paths]
}

function extractNuxtState(html) {
  const match = html.match(/<script[^>]*>window\.__NUXT__=([\s\S]*?)<\/script>/)
  if (!match) {
    return null
  }

  const sandbox = { window: {} }
  runInNewContext(`window.__NUXT__=${match[1]}`, sandbox, { timeout: 1000 })
  return sandbox.window.__NUXT__
}

function extractApplicationJsonBlocks(html) {
  const pattern = /<script[^>]+type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi
  const blocks = []
  let match = pattern.exec(html)

  while (match) {
    try {
      blocks.push(JSON.parse(decodeHtml(match[1].trim())))
    } catch {
      // Non-critical: many script payloads are not catalog data.
    }
    match = pattern.exec(html)
  }

  return blocks
}

function extractJsonLdBlocks(html) {
  const pattern = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  const blocks = []
  let match = pattern.exec(html)

  while (match) {
    const body = decodeHtml(match[1].trim())
    try {
      blocks.push(JSON.parse(body))
    } catch {
      // Some stores ship malformed JSON-LD; the runner records an empty result.
    }
    match = pattern.exec(html)
  }

  return blocks
}

function collectProducts(node) {
  if (!node) {
    return []
  }

  if (Array.isArray(node)) {
    return node.flatMap((item) => collectProducts(item))
  }

  if (typeof node !== 'object') {
    return []
  }

  const type = Array.isArray(node['@type']) ? node['@type'].join(',') : node['@type']
  const isProduct = typeof type === 'string' && type.toLowerCase().includes('product')
  const hasOffer = Boolean(node.offers?.price || node.offers?.lowPrice)
  const own = isProduct || (node.name && hasOffer) ? [node] : []
  const nested = Object.values(node).flatMap((value) => collectProducts(value))

  return [...own, ...nested]
}

function extractAstykzhanCategoryTitle(html, path) {
  const heading = cleanText(matchOne(html, /<h1[^>]*>([\s\S]*?)<\/h1>/))
  if (heading) {
    return heading
  }

  return titleizeSlug(path.split('/').at(-1) ?? 'catalog')
}

function extractAstykzhanProductsFromHtml(html, store, category = 'Каталог') {
  const blocks = html.match(/<div class="catalog-product"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/g) ?? []

  return blocks.map((block, index) => normalizeAstykzhanProduct(block, store, index, category)).filter(Boolean)
}

function normalizeProduct(item, store, index) {
  const price = toNumber(item.offers?.price ?? item.offers?.lowPrice ?? item.price)
  if (!item.name || !price) {
    return null
  }

  const image = Array.isArray(item.image) ? item.image[0] : item.image

  return {
    id: `${store.id}-${slugify(item.name)}-${index}`,
    name: String(item.name).trim(),
    category: 'Каталог',
    storeId: store.id,
    price,
    oldPrice: undefined,
    unit: 'шт',
    rating: 4.2,
    source: 'scrape',
    image: typeof image === 'string' ? image : undefined,
    updatedAt: new Date().toISOString(),
  }
}

function collectWoltItems(node) {
  if (!node) {
    return []
  }

  if (Array.isArray(node)) {
    return node.flatMap((item) => collectWoltItems(item))
  }

  if (typeof node !== 'object') {
    return []
  }

  const looksLikeItem =
    typeof node.id === 'string' &&
    typeof node.name === 'string' &&
    typeof node.price === 'number' &&
    Array.isArray(node.images)
  const own = looksLikeItem ? [node] : []
  const nested = Object.values(node).flatMap((value) => collectWoltItems(value))

  return [...own, ...nested]
}

function normalizeWoltProduct(item, store) {
  const price = Math.round(item.price / 100)
  const oldPrice = typeof item.original_price === 'number' ? Math.round(item.original_price / 100) : undefined
  const image = item.images?.[0]?.url

  if (!item.name || !price) {
    return null
  }

  return {
    id: `${store.id}-${item.id}`,
    name: item.name,
    category: item.tags?.[0]?.label ?? 'Wolt Market',
    storeId: store.id,
    price,
    oldPrice,
    unit: item.unit_info ?? 'шт',
    rating: 4.7,
    source: 'scrape',
    image: typeof image === 'string' ? image : undefined,
    updatedAt: new Date().toISOString(),
  }
}

export function normalizeMinpriceProducts(items) {
  const products = []

  for (const item of items) {
    const offers = Array.isArray(item.stores) ? item.stores : []
    for (const offer of offers) {
      if (offer.city_id !== ASTANA_CITY_ID || offer.in_stock === false || !offer.price) {
        continue
      }

      const oldPrice =
        typeof offer.previous_price === 'number' && offer.previous_price > offer.price
          ? Math.round(offer.previous_price)
          : undefined
      const chainSlug = offer.chain_slug ?? offer.store_source
      const storeId = minpriceStoreMap[chainSlug] ?? `minprice-${chainSlug ?? 'store'}`

      products.push({
        id: `minprice-${item.uuid}-${offer.chain_id}-${offer.ext_product_id ?? offer.store_id}`,
        name: cleanText(item.title || offer.ext_product_title),
        category: item.canonical_categories?.[0] ?? item.categories?.at(-1) ?? 'Каталог',
        storeId,
        storeName: offer.chain_name,
        storeAccent: colorForStore(storeId),
        price: Math.round(offer.price),
        oldPrice,
        unit: formatMinpriceUnit(item),
        rating: 4.5,
        source: 'minprice',
        image: absoluteMinpriceMedia(item.image_url || offer.ext_product_image),
        updatedAt: offer.updated_at ?? new Date().toISOString(),
        productUrl: offer.url,
        minpriceUuid: item.uuid,
      })
    }
  }

  return products.filter((product) => product.name && product.price)
}

function normalizeFixPriceProduct(item, store, categoryTitle) {
  const price = toNumber(item.price ?? item.minPrice)
  if (!item.title || !price || item.inStock === 0 || item.inStock === false) {
    return null
  }

  return {
    id: `fixprice-${item.id}-${item.variantId ?? 'main'}`,
    name: cleanText(item.title),
    category: categoryTitle,
    storeId: store.id,
    price,
    oldPrice: undefined,
    unit: 'шт',
    rating: 4.3,
    source: 'scrape',
    image: item._image ?? item.images?.[0]?.src ?? item.resources?.[0]?.src,
    updatedAt: new Date().toISOString(),
    productUrl: item.url ? new URL(`/ru/catalog/${item.url}`, store.baseUrl).toString() : store.baseUrl,
  }
}

function normalizeAstykzhanProduct(block, store, index, category) {
  const id = matchOne(block, /data-id="([^"]+)"/) ?? `sale-${index}`
  const name = cleanText(matchOne(block, /catalog-product__title"[^>]*>([\s\S]*?)<\/h4>/))
  const price = toNumber(matchOne(block, /catalog-product__price-price"[^>]*data-price="([^"]+)"/))
  const oldPrice = toNumber(matchOne(block, /catalog-product__price-sub_old">\s*([\s\S]*?)\s*<\/div>/))
  const imagePath = matchOne(block, /background-image:\s*url\('([^']+)'\)/)
  const productPath = matchOne(block, /data-product_url="([^"]+)"/)

  if (!name || !price) {
    return null
  }

  return {
    id: `astykzhan-${id}`,
    name,
    category,
    storeId: store.id,
    price,
    oldPrice: oldPrice && oldPrice > price ? oldPrice : undefined,
    unit: 'шт',
    rating: 4.4,
    source: 'scrape',
    image: imagePath ? new URL(imagePath, store.baseUrl).toString() : undefined,
    updatedAt: new Date().toISOString(),
    productUrl: productPath ? new URL(productPath, store.baseUrl).toString() : store.baseUrl,
  }
}

function dedupeProducts(products) {
  return [...new Map(products.map((product) => [product.id, product])).values()]
}

function parseMaxPages(value) {
  if (String(value).toLowerCase() === 'all') {
    return Infinity
  }

  const pages = Number.parseInt(value, 10)
  return Number.isFinite(pages) && pages > 0 ? pages : 12
}

function parsePositiveInteger(value, fallback, min = 1, max = Infinity) {
  const number = Number.parseInt(value, 10)
  if (!Number.isFinite(number)) {
    return fallback
  }

  return Math.min(max, Math.max(min, number))
}

function formatMinpriceUnit(item) {
  const qty = Number.parseFloat(item.measure_unit_qty)
  const unit = unitLabel(item.measure_unit_kind || item.measure_unit)

  if (Number.isFinite(qty) && qty > 0 && unit) {
    const normalized = Number.isInteger(qty) ? qty : Number(qty.toFixed(2))
    return `${normalized} ${unit}`
  }

  return item.measure_unit || 'шт'
}

function unitLabel(value) {
  const labels = {
    g: 'г',
    kg: 'кг',
    ml: 'мл',
    l: 'л',
    pcs: 'шт',
    piece: 'шт',
    шт: 'шт',
  }
  return labels[value] ?? value
}

function absoluteMinpriceMedia(value) {
  if (!value) {
    return undefined
  }

  if (String(value).startsWith('/')) {
    return `https://backend.minprice.kz${value}`
  }

  return value
}

function colorForStore(storeId) {
  const colors = {
    'airba-fresh': '#2f7d55',
    arbuz: '#e34234',
    'a-store': '#22577a',
    galmart: '#7c3aed',
    magnumgo: '#f05a28',
    small: '#0f766e',
    spar: '#00843d',
    toimart: '#cc2b2b',
    'wolt-market': '#009de0',
    fixprice: '#1d4ed8',
    astykzhan: '#c2410c',
  }
  return colors[storeId] ?? '#475569'
}

function matchOne(value, pattern) {
  return value.match(pattern)?.[1]
}

function cleanText(value) {
  return String(value ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanCatalogPath(value) {
  return decodeHtml(String(value ?? ''))
    .replace(/^\/?catalog\/?/i, '')
    .replace(/^\/+|\/+$/g, '')
    .trim()
}

function rememberCookies(headers, jar) {
  const cookies = headers.getSetCookie?.() ?? []

  for (const cookie of cookies) {
    const [pair] = cookie.split(';')
    const separatorIndex = pair.indexOf('=')
    if (separatorIndex <= 0) {
      continue
    }

    const name = pair.slice(0, separatorIndex).trim()
    const value = pair.slice(separatorIndex + 1).trim()
    if (/max-age=0/i.test(cookie)) {
      jar.delete(name)
    } else {
      jar.set(name, value)
    }
  }
}

function formatCookieHeader(jar) {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join('; ')
}

function titleizeSlug(value) {
  return String(value ?? 'catalog')
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(' ')
}

function toNumber(value) {
  if (typeof value === 'number') {
    return value
  }

  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.replace(/&nbsp;/g, ' ').replace(/[^\d.,]/g, '').replace(',', '.')
  const number = Number.parseFloat(normalized)
  return Number.isFinite(number) ? Math.round(number) : undefined
}

function slugify(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-zа-я0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)
}

function decodeHtml(value) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
