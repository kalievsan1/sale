import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const cacheFile = join(here, 'cache', 'products.json')
const now = new Date().toISOString()

export const stores = [
  {
    id: 'airba-fresh',
    name: 'Airba Fresh',
    city: 'Астана',
    baseUrl: 'https://m.airbafresh.kz/',
    sourceUrl: 'https://m.airbafresh.kz/',
    accent: '#2f7d55',
    scrapeStrategy: 'manual',
    coverage: 'aggregator',
  },
  {
    id: 'arbuz',
    name: 'Arbuz',
    city: 'Астана',
    baseUrl: 'https://arbuz.kz/ru/astana',
    sourceUrl: 'https://arbuz.kz/ru/astana',
    accent: '#e34234',
    scrapeStrategy: 'manual',
    coverage: 'aggregator',
  },
  {
    id: 'a-store',
    name: 'A-store',
    city: 'Казахстан',
    baseUrl: 'https://a-store.kz/',
    sourceUrl: 'https://a-store.kz/',
    accent: '#22577a',
    scrapeStrategy: 'manual',
    coverage: 'aggregator',
  },
  {
    id: 'galmart',
    name: 'Galmart',
    city: 'Астана',
    baseUrl: 'https://galmart.kz/',
    sourceUrl: 'https://galmart.kz/',
    accent: '#7c3aed',
    scrapeStrategy: 'manual',
    coverage: 'aggregator',
  },
  {
    id: 'magnumgo',
    name: 'MagnumGO',
    city: 'Астана',
    baseUrl: 'https://magnum.kz/MagnumGo',
    sourceUrl: 'https://magnum.kz/MagnumGo',
    accent: '#f05a28',
    scrapeStrategy: 'manual',
    coverage: 'aggregator',
  },
  {
    id: 'small',
    name: 'Small',
    city: 'Астана',
    baseUrl: 'https://small.kz/ru/astana',
    sourceUrl: 'https://small.kz/ru/astana',
    accent: '#0f766e',
    scrapeStrategy: 'manual',
    coverage: 'aggregator',
  },
  {
    id: 'spar',
    name: 'Spar',
    city: 'Астана',
    baseUrl: 'https://www.spar-international.com/',
    sourceUrl: 'https://www.spar-international.com/country/kazakhstan/',
    accent: '#00843d',
    scrapeStrategy: 'manual',
    coverage: 'aggregator',
  },
  {
    id: 'toimart',
    name: 'Toimart',
    city: 'Астана',
    baseUrl: 'https://toimart.kz/',
    sourceUrl: 'https://toimart.kz/',
    accent: '#cc2b2b',
    scrapeStrategy: 'manual',
    coverage: 'aggregator',
  },
  {
    id: 'wolt-market',
    name: 'Wolt Market',
    city: 'Астана',
    baseUrl: 'https://wolt.com/kk/kaz/astana',
    sourceUrl: 'https://wolt.com/kk/kaz/astana/venue/wolt-market-astana',
    accent: '#009de0',
    scrapeStrategy: 'manual',
    coverage: 'aggregator',
  },
  {
    id: 'astykzhan',
    name: 'Astykzhan',
    city: 'Астана',
    baseUrl: 'https://astykzhan.kz/',
    sourceUrl: 'https://astykzhan.kz/',
    accent: '#c2410c',
    scrapeStrategy: 'public-html',
    coverage: 'catalog',
  },
  {
    id: 'fixprice',
    name: 'FixPrice',
    city: 'Астана',
    baseUrl: 'https://fix-price.kz/catalog/',
    sourceUrl: 'https://fix-price.kz/catalog/',
    accent: '#1d4ed8',
    scrapeStrategy: 'fixprice-html',
    coverage: 'catalog',
  },
  {
    id: 'minprice',
    name: 'Minprice',
    city: 'Астана',
    baseUrl: 'https://minprice.kz/',
    sourceUrl: 'https://backend.minprice.kz/api',
    accent: '#111827',
    scrapeStrategy: 'minprice-api',
    coverage: 'aggregator',
  },
]

const products = [
  {
    id: 'milk-airba-1',
    name: 'Молоко 3.2% FoodMaster',
    category: 'Молочные',
    storeId: 'airba-fresh',
    price: 459,
    oldPrice: 549,
    unit: '1 л',
    rating: 4.8,
    source: 'seed',
    image: 'https://images.unsplash.com/photo-1563636619-e9143da7973b?auto=format&fit=crop&w=800&q=80',
  },
  {
    id: 'eggs-arbuz-1',
    name: 'Яйца куриные C1',
    category: 'Завтрак',
    storeId: 'arbuz',
    price: 789,
    oldPrice: 940,
    unit: '10 шт',
    rating: 4.7,
    source: 'seed',
    image: 'https://images.unsplash.com/photo-1518569656558-1f25e69d93d7?auto=format&fit=crop&w=800&q=80',
  },
  {
    id: 'banana-magnum-1',
    name: 'Бананы весовые',
    category: 'Фрукты',
    storeId: 'magnumgo',
    price: 699,
    oldPrice: 849,
    unit: '1 кг',
    rating: 4.6,
    source: 'seed',
    image: 'https://images.unsplash.com/photo-1528825871115-3581a5387919?auto=format&fit=crop&w=800&q=80',
  },
  {
    id: 'rice-galmart-1',
    name: 'Рис длиннозерный',
    category: 'Бакалея',
    storeId: 'galmart',
    price: 1090,
    oldPrice: 1390,
    unit: '900 г',
    rating: 4.5,
    source: 'seed',
    image: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=800&q=80',
  },
  {
    id: 'chicken-small-1',
    name: 'Филе куриное охлажденное',
    category: 'Мясо',
    storeId: 'small',
    price: 2590,
    oldPrice: 3190,
    unit: '1 кг',
    rating: 4.4,
    source: 'seed',
    image: 'https://images.unsplash.com/photo-1604503468506-a8da13d82791?auto=format&fit=crop&w=800&q=80',
  },
  {
    id: 'water-spar-1',
    name: 'Вода питьевая негазированная',
    category: 'Напитки',
    storeId: 'spar',
    price: 1090,
    oldPrice: 1290,
    unit: '6 x 1.5 л',
    rating: 4.9,
    source: 'seed',
    image: 'https://images.unsplash.com/photo-1523362628745-0c100150b504?auto=format&fit=crop&w=800&q=80',
  },
  {
    id: 'coffee-wolt-1',
    name: 'Кофе молотый Arabica',
    category: 'Напитки',
    storeId: 'wolt-market',
    price: 1890,
    oldPrice: 2490,
    unit: '250 г',
    rating: 4.8,
    source: 'seed',
    image: 'https://images.unsplash.com/photo-1442512595331-e89e73853f31?auto=format&fit=crop&w=800&q=80',
  },
  {
    id: 'apples-astykzhan-1',
    name: 'Яблоки Казахстанские',
    category: 'Фрукты',
    storeId: 'astykzhan',
    price: 579,
    oldPrice: 699,
    unit: '1 кг',
    rating: 4.6,
    source: 'seed',
    image: 'https://images.unsplash.com/photo-1570913149827-d2ac84ab3f9a?auto=format&fit=crop&w=800&q=80',
  },
  {
    id: 'detergent-astore-1',
    name: 'Гель для стирки универсальный',
    category: 'Дом',
    storeId: 'a-store',
    price: 2590,
    oldPrice: 3390,
    unit: '1.95 л',
    rating: 4.3,
    source: 'seed',
    image: 'https://images.unsplash.com/photo-1585421514738-01798e348b17?auto=format&fit=crop&w=800&q=80',
  },
  {
    id: 'tomatoes-toimart-1',
    name: 'Томаты свежие',
    category: 'Овощи',
    storeId: 'toimart',
    price: 990,
    oldPrice: 1290,
    unit: '1 кг',
    rating: 4.4,
    source: 'seed',
    image: 'https://images.unsplash.com/photo-1546470427-e26264be0b0d?auto=format&fit=crop&w=800&q=80',
  },
  {
    id: 'cheese-airba-1',
    name: 'Сыр Гауда нарезка',
    category: 'Молочные',
    storeId: 'airba-fresh',
    price: 1390,
    oldPrice: 1690,
    unit: '200 г',
    rating: 4.7,
    source: 'seed',
    image: 'https://images.unsplash.com/photo-1486297678162-eb2a19b0a32d?auto=format&fit=crop&w=800&q=80',
  },
  {
    id: 'bread-galmart-1',
    name: 'Хлеб цельнозерновой',
    category: 'Выпечка',
    storeId: 'galmart',
    price: 349,
    oldPrice: 429,
    unit: '1 шт',
    rating: 4.5,
    source: 'seed',
    image: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=800&q=80',
  },
]

export const fallbackProducts = products.map((product) => ({
  ...product,
  updatedAt: now,
}))

export function enrichProducts(input = fallbackProducts) {
  return input.map((product) => {
    const store = stores.find((item) => item.id === product.storeId)
    const discountPercent = product.oldPrice
      ? Math.round(((product.oldPrice - product.price) / product.oldPrice) * 100)
      : 0

    return {
      ...product,
      storeName: product.storeName ?? store?.name ?? 'Unknown',
      storeAccent: product.storeAccent ?? store?.accent ?? '#475569',
      discountPercent,
      savings: product.oldPrice ? product.oldPrice - product.price : 0,
    }
  })
}

export async function loadProducts() {
  try {
    const cache = JSON.parse(await readFile(cacheFile, 'utf8'))
    if (Array.isArray(cache.products) && cache.products.length > 0) {
      return {
        products: enrichProducts(cache.products),
        updatedAt: cache.updatedAt,
        source: 'cache',
      }
    }
  } catch {
    // Fresh installs start with curated seed data.
  }

  return {
    products: enrichProducts(fallbackProducts),
    updatedAt: now,
    source: 'seed',
  }
}

export async function saveProducts(input) {
  await mkdir(dirname(cacheFile), { recursive: true })
  const payload = {
    updatedAt: new Date().toISOString(),
    products: input,
  }
  await writeFile(cacheFile, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  return payload
}
