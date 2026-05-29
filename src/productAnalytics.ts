import type { Product } from './types'

export type ProductGroup = {
  key: string
  name: string
  category: string
  unit: string
  image?: string
  minpriceUuid?: string
  offers: Product[]
  bestOffer: Product
  minPrice: number
  maxPrice: number
  averagePrice: number
  previousMinPrice?: number
  savings: number
  discountPercent: number
  priceSpread: number
}

export function groupProducts(products: Product[]) {
  const buckets = new Map<string, Product[]>()

  for (const product of products) {
    const key = product.minpriceUuid ? `minprice:${product.minpriceUuid}` : `offer:${product.id}`
    buckets.set(key, [...(buckets.get(key) ?? []), product])
  }

  return [...buckets.entries()].map(([key, offers]) => buildProductGroup(key, offers))
}

export function sortOffersByPrice(offers: Product[]) {
  return [...offers].sort((a, b) => a.price - b.price || a.storeName.localeCompare(b.storeName, 'ru'))
}

function buildProductGroup(key: string, offers: Product[]): ProductGroup {
  const sortedOffers = sortOffersByPrice(offers)
  const bestOffer = sortedOffers[0]
  const prices = sortedOffers.map((offer) => offer.price)
  const oldPrices = sortedOffers
    .map((offer) => offer.oldPrice)
    .filter((price): price is number => typeof price === 'number' && price > 0)
  const minPrice = Math.min(...prices)
  const maxPrice = Math.max(...prices)
  const averagePrice = Math.round(prices.reduce((sum, price) => sum + price, 0) / prices.length)
  const previousMinPrice = oldPrices.length > 0 ? Math.min(...oldPrices) : undefined
  const fallbackPrevious = previousMinPrice && previousMinPrice > minPrice ? previousMinPrice : undefined
  const savings = fallbackPrevious ? fallbackPrevious - minPrice : Math.max(...sortedOffers.map((offer) => offer.savings ?? 0))
  const discountPercent = fallbackPrevious ? Math.round((savings / fallbackPrevious) * 100) : bestOffer.discountPercent

  return {
    key,
    name: bestOffer.name,
    category: bestOffer.category,
    unit: bestOffer.unit,
    image: bestOffer.image,
    minpriceUuid: bestOffer.minpriceUuid,
    offers: sortedOffers,
    bestOffer,
    minPrice,
    maxPrice,
    averagePrice,
    previousMinPrice: fallbackPrevious,
    savings,
    discountPercent,
    priceSpread: maxPrice - minPrice,
  }
}
