export type StoreCoverage =
  | 'catalog'
  | 'promo'
  | 'requires-address'
  | 'requires-location'
  | 'city-check'
  | 'needs-local-feed'
  | 'aggregator'

export type Store = {
  id: string
  name: string
  city: string
  baseUrl: string
  sourceUrl: string
  accent: string
  scrapeStrategy: string
  coverage: StoreCoverage
}

export type Product = {
  id: string
  name: string
  category: string
  storeId: string
  storeName: string
  storeAccent: string
  price: number
  oldPrice?: number
  unit: string
  rating: number
  source: 'seed' | 'scrape' | 'minprice'
  image?: string
  updatedAt: string
  discountPercent: number
  savings: number
  productUrl?: string
  minpriceUuid?: string
}

export type Cart = Record<string, number>
export type Page = 'home' | 'catalog' | 'discounts' | 'favorites' | 'cart'
export type SortMode = 'deal' | 'price-asc' | 'price-desc' | 'rating'

export type PriceHistoryPoint = {
  date: string
  datetime?: string
  price: number
  in_stock?: boolean
}

export type PriceHistoryStore = {
  store_id: number
  store_name: string
  chain_source?: string
  ext_product_id?: number
  ext_product_title?: string
  prices: PriceHistoryPoint[]
}

export type PriceHistoryPayload = {
  product_uuid: string
  product_title: string
  days: number
  stores: PriceHistoryStore[]
}
