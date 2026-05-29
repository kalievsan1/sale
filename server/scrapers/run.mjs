import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fallbackProducts, saveProducts, stores } from '../data/catalog.mjs'
import { scrapeSource } from './generic.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const reportFile = join(here, '..', 'data', 'cache', 'scrape-report.json')
const cacheFile = join(here, '..', 'data', 'cache', 'products.json')
const networkEnabled = process.env.SCRAPER_ENABLE_NETWORK === '1'
const storeFilter = new Set(
  (process.env.SCRAPER_STORES ?? '')
    .split(',')
    .map((storeId) => storeId.trim())
    .filter(Boolean),
)
const selectedStores = storeFilter.size > 0 ? stores.filter((store) => storeFilter.has(store.id)) : stores

if (!networkEnabled) {
  console.log('Network scraping is off. Run with SCRAPER_ENABLE_NETWORK=1 after checking store terms.')
  await writeReport({
    updatedAt: new Date().toISOString(),
    status: 'skipped',
    results: stores.map((store) => ({
      storeId: store.id,
      status: 'skipped',
      reason: 'network-disabled',
      products: [],
    })),
  })
  process.exit(0)
}

const results = []

for (const store of selectedStores) {
  try {
    console.log(`Scraping ${store.name}...`)
    results.push(await scrapeSource(store))
  } catch (error) {
    results.push({
      storeId: store.id,
      status: 'error',
      reason: error instanceof Error ? error.message : 'unknown-error',
      products: [],
    })
  }

  await sleep(1400)
}

const scrapedProducts = results.flatMap((result) => result.products)
if (scrapedProducts.length > 0) {
  const baseProducts = await getBaseProducts(results)
  await saveProducts(mergeProducts(baseProducts, scrapedProducts))
}

await writeReport({
  updatedAt: new Date().toISOString(),
  status: scrapedProducts.length > 0 ? 'ok' : 'empty',
  productCount: scrapedProducts.length,
  results,
})

console.log(`Done. Live products found: ${scrapedProducts.length}`)

function mergeProducts(seedProducts, scrapedProducts) {
  const byId = new Map(seedProducts.map((product) => [product.id, product]))
  for (const product of scrapedProducts) {
    byId.set(product.id, product)
  }
  return [...byId.values()]
}

async function getBaseProducts(results) {
  if (storeFilter.size === 0) {
    return fallbackProducts
  }

  const replacedStores = new Set(
    results.filter((result) => Array.isArray(result.products) && result.products.length > 0).map((result) => result.storeId),
  )

  try {
    const cache = JSON.parse(await readFile(cacheFile, 'utf8'))
    if (Array.isArray(cache.products) && cache.products.length > 0) {
      return cache.products.filter((product) => !replacedStores.has(product.storeId))
    }
  } catch {
    // Filtered runs can still start from the curated seed data.
  }

  return fallbackProducts.filter((product) => !replacedStores.has(product.storeId))
}

async function writeReport(report) {
  await mkdir(dirname(reportFile), { recursive: true })
  await writeFile(reportFile, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
