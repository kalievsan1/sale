import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import cors from 'cors'
import express from 'express'
import { enrichProducts, loadProducts, stores } from './data/catalog.mjs'
import { normalizeMinpriceProducts } from './scrapers/generic.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const clientDist = join(here, '..', 'dist')
const app = express()
const port = Number(process.env.PORT ?? 4317)
const minpriceApi = 'https://backend.minprice.kz/api'
const minpriceHistoryCache = new Map()
const minpriceSearchCache = new Map()
let minpriceGuestUuid = null

app.use(cors())
app.use(express.json())

app.get('/api/health', (_request, response) => {
  response.json({
    ok: true,
    city: 'Астана',
    stores: stores.length,
  })
})

app.get('/api/stores', async (_request, response) => {
  response.json({
    city: 'Астана',
    stores,
    scrapeReport: await readScrapeReport(),
  })
})

app.get('/api/products', async (request, response) => {
  const { products, source, updatedAt } = await loadProducts()
  const query = String(request.query.q ?? '').trim().toLowerCase()
  const category = String(request.query.category ?? '').trim()
  const storeId = String(request.query.store ?? '').trim()

  const filtered = products.filter((product) => {
    const matchesQuery =
      !query ||
      product.name.toLowerCase().includes(query) ||
      product.storeName.toLowerCase().includes(query) ||
      product.category.toLowerCase().includes(query)
    const matchesCategory = !category || product.category === category
    const matchesStore = !storeId || product.storeId === storeId

    return matchesQuery && matchesCategory && matchesStore
  })

  response.json({
    city: 'Астана',
    source,
    updatedAt,
    products: filtered,
  })
})

app.get('/api/deals', async (_request, response) => {
  const { products, source, updatedAt } = await loadProducts()
  const deals = [...products]
    .filter((product) => product.oldPrice && product.discountPercent > 0)
    .sort((a, b) => b.discountPercent - a.discountPercent)

  response.json({
    city: 'Астана',
    source,
    updatedAt,
    products: deals,
  })
})

app.get('/api/search', async (request, response) => {
  const query = String(request.query.q ?? '').trim()
  if (!query) {
    response.json({
      city: 'Астана',
      source: 'empty-query',
      products: [],
    })
    return
  }

  const { products } = await loadProducts()
  const localMatches = products.filter((product) => matchesProductQuery(product, query))

  try {
    const liveProducts = await fetchMinpriceSearch(query)
    const exactLiveMatches = liveProducts.filter((product) => matchesProductQuery(product, query))
    response.json({
      city: 'Астана',
      source: 'cache+minprice-search',
      products: mergeProducts(localMatches, exactLiveMatches.length > 0 ? exactLiveMatches : liveProducts),
    })
  } catch (error) {
    response.json({
      city: 'Астана',
      source: 'cache-search',
      warning: error instanceof Error ? error.message : 'live-search-unavailable',
      products: enrichProducts(localMatches),
    })
  }
})

app.get('/api/products/:uuid/price-history', async (request, response) => {
  const uuid = String(request.params.uuid ?? '').trim()
  if (!/^[0-9a-f-]{36}$/i.test(uuid)) {
    response.status(400).json({ error: 'invalid-product-uuid' })
    return
  }

  try {
    const history = await fetchMinpriceHistory(uuid)
    response.json({
      city: 'Астана',
      source: 'minprice',
      history,
    })
  } catch (error) {
    response.status(502).json({
      error: 'minprice-history-unavailable',
      message: error instanceof Error ? error.message : 'unknown-error',
    })
  }
})

app.use(express.static(clientDist))

app.get(/^(?!\/api).*/, (_request, response) => {
  response.sendFile(join(clientDist, 'index.html'))
})

app.listen(port, () => {
  console.log(`Deal Hunter API listening on http://localhost:${port}`)
})

async function readScrapeReport() {
  try {
    return JSON.parse(await readFile(join(here, 'data', 'cache', 'scrape-report.json'), 'utf8'))
  } catch {
    return {
      status: 'never-run',
      updatedAt: null,
      results: [],
    }
  }
}

async function fetchMinpriceHistory(uuid) {
  const cached = minpriceHistoryCache.get(uuid)
  if (cached && Date.now() - cached.timestamp < 30 * 60 * 1000) {
    return cached.payload
  }

  const guestUuid = await getMinpriceGuestUuid()
  const response = await fetch(`${minpriceApi}/products/${uuid}/price-history/?city_id=2`, {
    headers: {
      accept: 'application/json',
      'user-agent': 'DealHunterAstanaBot/0.1 (+local development; respects robots.txt)',
      'x-guest-uuid': guestUuid,
      'x-platform': 'web',
    },
  })

  if (!response.ok) {
    throw new Error(`minprice HTTP ${response.status}`)
  }

  const payload = await response.json()
  minpriceHistoryCache.set(uuid, {
    timestamp: Date.now(),
    payload,
  })
  return payload
}

async function fetchMinpriceSearch(query) {
  const cacheKey = query.toLowerCase()
  const cached = minpriceSearchCache.get(cacheKey)
  if (cached && Date.now() - cached.timestamp < 10 * 60 * 1000) {
    return cached.payload
  }

  const guestUuid = await getMinpriceGuestUuid()
  const response = await fetch(`${minpriceApi}/search/?q=${encodeURIComponent(query)}&city_id=2`, {
    headers: {
      accept: 'application/json',
      'user-agent': 'DealHunterAstanaBot/0.1 (+local development; respects robots.txt)',
      'x-guest-uuid': guestUuid,
      'x-platform': 'web',
    },
  })

  if (!response.ok) {
    throw new Error(`minprice search HTTP ${response.status}`)
  }

  const payload = await response.json()
  const products = enrichProducts(normalizeMinpriceProducts(payload.hits ?? payload.results ?? []))
  minpriceSearchCache.set(cacheKey, {
    timestamp: Date.now(),
    payload: products,
  })
  return products
}

async function getMinpriceGuestUuid() {
  if (minpriceGuestUuid) {
    return minpriceGuestUuid
  }

  const response = await fetch(`${minpriceApi}/session/init/`, {
    headers: {
      accept: 'application/json',
      'user-agent': 'DealHunterAstanaBot/0.1 (+local development; respects robots.txt)',
    },
  })

  if (!response.ok) {
    throw new Error(`minprice session HTTP ${response.status}`)
  }

  const payload = await response.json()
  if (!payload.guest_uuid) {
    throw new Error('minprice session has no guest_uuid')
  }

  minpriceGuestUuid = payload.guest_uuid
  return minpriceGuestUuid
}

function matchesProductQuery(product, query) {
  const needle = query.toLowerCase()
  return [product.name, product.storeName, product.category]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(needle))
}

function mergeProducts(localProducts, liveProducts) {
  const byId = new Map()
  for (const product of [...localProducts, ...liveProducts]) {
    byId.set(product.id, product)
  }
  return enrichProducts([...byId.values()])
}
