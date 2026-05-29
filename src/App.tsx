import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import {
  ArrowDownUp,
  BadgePercent,
  BarChart3,
  Check,
  ChevronDown,
  ChevronLeft,
  ExternalLink,
  Heart,
  Home,
  LineChart,
  Minus,
  Moon,
  Plus,
  Search,
  ShoppingCart,
  SlidersHorizontal,
  Star,
  Store,
  Sun,
  Trash2,
  TrendingDown,
  X,
} from 'lucide-react'
import './App.css'
import { fallbackProducts, fallbackStores } from './data/fallbackCatalog'
import { groupProducts, sortOffersByPrice, type ProductGroup } from './productAnalytics'
import { useLocalStorage } from './hooks/useLocalStorage'
import type { Cart, Page, PriceHistoryPayload, Product, SortMode, Store as StoreType } from './types'

const navItems: Array<{ id: Page; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Главная', icon: Home },
  { id: 'catalog', label: 'Каталог', icon: Search },
  { id: 'discounts', label: 'Скидки', icon: BadgePercent },
  { id: 'favorites', label: 'Избранное', icon: Heart },
  { id: 'cart', label: 'Корзина', icon: ShoppingCart },
]

const sortLabels: Record<SortMode, string> = {
  deal: 'Выгода',
  'price-asc': 'Дешевле',
  'price-desc': 'Дороже',
  rating: 'Рейтинг',
}

const PRODUCT_GRID_INITIAL_COUNT = 30
const PRODUCT_GRID_BATCH_SIZE = 24

type GridActions = {
  cart: Cart
  favoriteSet: Set<string>
  onAdd: (productId: string) => void
  onFavorite: (groupKey: string) => void
  onOpen: (groupKey: string) => void
}

type FilterOption = {
  value: string
  label: string
}

type HistorySeries = {
  name: string
  color: string
  points: Array<{
    date: string
    price: number
  }>
}

type LiveSearchState = {
  query: string
  status: 'idle' | 'loading' | 'ready' | 'error'
  products: Product[]
}

type AppTheme = 'light' | 'dark'

function App() {
  const [page, setPage] = useState<Page>('home')
  const [products, setProducts] = useState<Product[]>(fallbackProducts)
  const [stores, setStores] = useState<StoreType[]>(fallbackStores)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('Все')
  const [storeFilter, setStoreFilter] = useState('all')
  const [sortMode, setSortMode] = useState<SortMode>('deal')
  const [favorites, setFavorites] = useLocalStorage<string[]>('deal-hunter:favorites', [])
  const [cart, setCart] = useLocalStorage<Cart>('deal-hunter:cart', {})
  const [theme, setTheme] = useLocalStorage<AppTheme>('deal-hunter:theme', 'light')
  const [dataSource, setDataSource] = useState('seed')
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null)
  const [liveSearch, setLiveSearch] = useState<LiveSearchState>({
    query: '',
    status: 'idle',
    products: [],
  })

  useEffect(() => {
    let cancelled = false

    async function loadCatalog() {
      try {
        const [productsResponse, storesResponse] = await Promise.all([
          fetch('/api/products'),
          fetch('/api/stores'),
        ])
        const productsPayload = await productsResponse.json()
        const storesPayload = await storesResponse.json()

        if (!cancelled) {
          setProducts(productsPayload.products ?? fallbackProducts)
          setStores(storesPayload.stores ?? fallbackStores)
          setDataSource(productsPayload.source ?? 'api')
        }
      } catch {
        if (!cancelled) {
          setProducts(fallbackProducts)
          setStores(fallbackStores)
          setDataSource('offline-seed')
        }
      }
    }

    loadCatalog()

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
  }, [theme])

  useEffect(() => {
    const needle = query.trim()
    if (!needle) {
      return
    }

    const controller = new AbortController()
    const timeout = window.setTimeout(async () => {
      setLiveSearch((current) => ({
        ...current,
        query: needle,
        status: 'loading',
      }))

      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(needle)}`, {
          signal: controller.signal,
        })
        const payload = await response.json()

        setLiveSearch({
          query: needle,
          status: 'ready',
          products: payload.products ?? [],
        })
      } catch {
        if (!controller.signal.aborted) {
          setLiveSearch({
            query: needle,
            status: 'error',
            products: [],
          })
        }
      }
    }, 280)

    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [query])

  const productGroups = useMemo(() => groupProducts(products), [products])
  const categories = useMemo(
    () => ['Все', ...Array.from(new Set(productGroups.map((group) => group.category))).sort()],
    [productGroups],
  )
  const favoriteSet = useMemo(() => new Set(favorites), [favorites])
  const cartCount = Object.values(cart).reduce((sum, quantity) => sum + quantity, 0)
  const normalizedQuery = query.trim()
  const searchActive = normalizedQuery.length > 0
  const searchGroups = useMemo(() => {
    if (!searchActive || liveSearch.query !== normalizedQuery) {
      return []
    }

    return sortProductGroups(groupProducts(liveSearch.products), sortMode)
  }, [liveSearch.products, liveSearch.query, normalizedQuery, searchActive, sortMode])

  const filteredGroups = useMemo(() => {
    const needle = query.trim().toLowerCase()

    return productGroups
      .filter((group) => {
        const matchesQuery =
          !needle ||
          group.name.toLowerCase().includes(needle) ||
          group.category.toLowerCase().includes(needle) ||
          group.offers.some((offer) => offer.storeName.toLowerCase().includes(needle))
        const matchesCategory = category === 'Все' || group.category === category
        const matchesStore = storeFilter === 'all' || group.offers.some((offer) => offer.storeId === storeFilter)

        return matchesQuery && matchesCategory && matchesStore
      })
      .sort((a, b) => {
        if (sortMode === 'price-asc') {
          return a.minPrice - b.minPrice
        }
        if (sortMode === 'price-desc') {
          return b.minPrice - a.minPrice
        }
        if (sortMode === 'rating') {
          return b.bestOffer.rating - a.bestOffer.rating
        }
        return b.savings - a.savings || b.discountPercent - a.discountPercent || b.offers.length - a.offers.length
      })
  }, [category, productGroups, query, sortMode, storeFilter])

  const dealGroups = useMemo(
    () =>
      productGroups
        .filter((group) => group.discountPercent > 0)
        .sort((a, b) => b.discountPercent - a.discountPercent || b.savings - a.savings),
    [productGroups],
  )
  const favoriteGroups = productGroups.filter(
    (group) => favoriteSet.has(group.key) || group.offers.some((offer) => favoriteSet.has(offer.id)),
  )
  const cartProducts = products.filter((product) => cart[product.id])
  const selectedGroup = selectedGroupKey ? productGroups.find((group) => group.key === selectedGroupKey) : null
  const cartTotal = cartProducts.reduce((sum, product) => sum + product.price * cart[product.id], 0)
  const cartSavings = cartProducts.reduce((sum, product) => sum + product.savings * cart[product.id], 0)

  function toggleFavorite(groupKey: string) {
    setFavorites((current) =>
      current.includes(groupKey) ? current.filter((id) => id !== groupKey) : [...current, groupKey],
    )
  }

  function addToCart(productId: string) {
    setCart((current) => ({
      ...current,
      [productId]: (current[productId] ?? 0) + 1,
    }))
  }

  function updateQuantity(productId: string, quantity: number) {
    setCart((current) => {
      const next = { ...current }
      if (quantity <= 0) {
        delete next[productId]
      } else {
        next[productId] = quantity
      }
      return next
    })
  }

  function clearSearch() {
    setQuery('')
    setLiveSearch({
      query: '',
      status: 'idle',
      products: [],
    })
  }

  function navigateTo(nextPage: Page) {
    setSelectedGroupKey(null)
    setPage(nextPage)
    clearSearch()
  }

  function toggleTheme() {
    setTheme((current) => (current === 'dark' ? 'light' : 'dark'))
  }

  const gridProps: GridActions = {
    cart,
    favoriteSet,
    onAdd: addToCart,
    onFavorite: toggleFavorite,
    onOpen: setSelectedGroupKey,
  }

  return (
    <div className="app-shell">
      <div className="japan-ornaments" aria-hidden="true">
        <span className="japan-sun" />
        <span className="katana-mark" />
        <span className="sakura-petal petal-one" />
        <span className="sakura-petal petal-two" />
        <span className="sakura-petal petal-three" />
        <span className="seal-mark">桜</span>
      </div>
      <header className="app-header" aria-label="Основная навигация">
        <button
          className="brand"
          type="button"
          onClick={() => navigateTo('home')}
        >
          <span className="brand-mark">
            <ShoppingCart size={20} strokeWidth={2.4} />
          </span>
          <span>
            <strong>Deal Hunter</strong>
            <small>Astana</small>
          </span>
        </button>

        <nav className="nav-list">
          {navItems.map((item) => {
            const Icon = item.icon
            const badge = item.id === 'cart' ? cartCount : item.id === 'favorites' ? favorites.length : 0
            return (
              <button
                className={`nav-button ${page === item.id && !selectedGroup ? 'active' : ''}`}
                type="button"
                key={item.id}
                onClick={() => navigateTo(item.id)}
                aria-label={item.label}
              >
                <Icon size={20} />
                <span>{item.label}</span>
                {badge > 0 ? <b>{badge}</b> : null}
              </button>
            )
          })}
        </nav>

        <div className="header-actions">
          <button
            className="theme-toggle"
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить темную тему'}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            <span>{theme === 'dark' ? 'Свет' : 'Ночь'}</span>
          </button>

          <div className="source-card">
          <span>Астана</span>
          <strong>{dataSource === 'cache' ? 'Live cache' : dataSource}</strong>
          </div>
        </div>
      </header>

      <main className="main-panel">
        <header className="topbar">
          <div>
            <p className="eyebrow">Астана</p>
            <h1>{selectedGroup ? 'Аналитика товара' : searchActive ? 'Поиск' : pageTitle(page)}</h1>
          </div>
          <div className="searchbox">
            <Search size={18} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Найти товар или магазин"
            />
            {query ? (
              <button className="clear-search" type="button" onClick={clearSearch} aria-label="Очистить поиск">
                <X size={18} />
              </button>
            ) : null}
          </div>
        </header>

        {selectedGroup ? (
          <ProductDetail
            cart={cart}
            favorite={favoriteSet.has(selectedGroup.key)}
            group={selectedGroup}
            stores={stores}
            onAdd={addToCart}
            onBack={() => setSelectedGroupKey(null)}
            onFavorite={toggleFavorite}
          />
        ) : null}

        {!selectedGroup && searchActive ? (
          <SearchResultsView
            groups={searchGroups}
            query={normalizedQuery}
            status={liveSearch.query === normalizedQuery ? liveSearch.status : 'loading'}
            {...gridProps}
          />
        ) : null}

        {!selectedGroup && !searchActive && page === 'home' ? (
          <HomeView groups={productGroups} stores={stores} deals={dealGroups} setPage={setPage} {...gridProps} />
        ) : null}

        {!selectedGroup && !searchActive && page === 'catalog' ? (
          <CatalogView
            categories={categories}
            category={category}
            groups={filteredGroups}
            sortMode={sortMode}
            storeFilter={storeFilter}
            stores={stores}
            onCategory={setCategory}
            onSort={setSortMode}
            onStore={setStoreFilter}
            {...gridProps}
          />
        ) : null}

        {!selectedGroup && !searchActive && page === 'discounts' ? <DiscountsView groups={dealGroups} {...gridProps} /> : null}

        {!selectedGroup && !searchActive && page === 'favorites' ? (
          <ProductGrid groups={favoriteGroups} emptyText="В избранном пока пусто" {...gridProps} />
        ) : null}

        {!selectedGroup && !searchActive && page === 'cart' ? (
          <CartView
            cart={cart}
            products={cartProducts}
            total={cartTotal}
            savings={cartSavings}
            onQuantity={updateQuantity}
          />
        ) : null}
      </main>
    </div>
  )
}

function HomeView({
  groups,
  stores,
  deals,
  setPage,
  cart,
  favoriteSet,
  onAdd,
  onFavorite,
  onOpen,
}: {
  groups: ProductGroup[]
  stores: StoreType[]
  deals: ProductGroup[]
  setPage: (page: Page) => void
} & GridActions) {
  const totalSavings = deals.reduce((sum, group) => sum + group.savings, 0)
  const heroDeals = useMemo(() => {
    const groceryHints = ['мол', 'шокол', 'напит', 'бакале', 'чай', 'кофе', 'кондитер', 'хлеб', 'овощ', 'фрукт', 'сыр', 'йогурт', 'вода']
    const groceryDeals = deals.filter((group) => {
      const searchable = `${group.name} ${group.category}`.toLowerCase()
      return groceryHints.some((hint) => searchable.includes(hint))
    })

    return (groceryDeals.length >= 3 ? groceryDeals : deals).slice(0, 3)
  }, [deals])

  return (
    <>
      <section className="metric-band" aria-label="Сводка">
        <Metric label="Магазины" value={stores.length.toString()} icon={Store} tone="green" />
        <Metric label="Товары" value={groups.length.toString()} icon={Search} tone="blue" />
        <Metric label="Скидки" value={deals.length.toString()} icon={BadgePercent} tone="orange" />
        <Metric label="Экономия" value={formatMoney(totalSavings)} icon={ArrowDownUp} tone="ink" />
      </section>

      <section className="hero-band">
        <div>
          <span className="status-pill">Агрегатор цен</span>
          <h2>Самые выгодные продукты по Астане в одной витрине</h2>
          <p>Airba Fresh, Arbuz, A-store, Galmart, MagnumGO, Small, Spar, Toimart, Wolt Market и Astykzhan.</p>
          <div className="hero-actions">
            <button className="primary-action" type="button" onClick={() => setPage('catalog')}>
              <Search size={18} />
              Каталог
            </button>
            <button className="ghost-action" type="button" onClick={() => setPage('discounts')}>
              <BadgePercent size={18} />
              Скидки
            </button>
          </div>
        </div>

        <aside className="hero-panel" aria-label="Подборка выгодных товаров">
          <div className="hero-seal">
            <span>得</span>
            <strong>Astana</strong>
          </div>
          <div className="hero-ticket-list">
            {heroDeals.map((deal) => (
              <button className="hero-ticket" type="button" key={deal.key} onClick={() => onOpen(deal.key)}>
                <img src={deal.image} alt={deal.name} />
                <span>-{deal.discountPercent}%</span>
                <strong>{formatMoney(deal.minPrice)}</strong>
              </button>
            ))}
          </div>
        </aside>
      </section>

      <SectionHeader title="Лучшие предложения" action="Все скидки" onAction={() => setPage('discounts')} />
      <ProductGrid
        groups={deals.slice(0, 6)}
        cart={cart}
        favoriteSet={favoriteSet}
        onAdd={onAdd}
        onFavorite={onFavorite}
        onOpen={onOpen}
      />

      <SectionHeader title="Магазины" />
      <section className="store-grid">
        {stores.map((store, index) => (
          <a
            className="store-tile"
            href={store.baseUrl}
            target="_blank"
            rel="noreferrer"
            key={store.id}
            style={{ '--delay': `${index * 45}ms` } as CSSProperties}
          >
            <span style={{ background: store.accent }} />
            <strong>{store.name}</strong>
            <small>{coverageLabel(store.coverage)}</small>
          </a>
        ))}
      </section>
    </>
  )
}

function CatalogView({
  categories,
  category,
  groups,
  sortMode,
  storeFilter,
  stores,
  onCategory,
  onSort,
  onStore,
  cart,
  favoriteSet,
  onAdd,
  onFavorite,
  onOpen,
}: {
  categories: string[]
  category: string
  groups: ProductGroup[]
  sortMode: SortMode
  storeFilter: string
  stores: StoreType[]
  onCategory: (category: string) => void
  onSort: (mode: SortMode) => void
  onStore: (storeId: string) => void
} & GridActions) {
  const storeOptions = useMemo(
    () => [
      { value: 'all', label: 'Все магазины' },
      ...stores.map((store) => ({
        value: store.id,
        label: store.name,
      })),
    ],
    [stores],
  )
  const sortOptions = useMemo(
    () =>
      Object.entries(sortLabels).map(([value, label]) => ({
        value,
        label,
      })),
    [],
  )

  return (
    <>
      <section className="toolbar" aria-label="Фильтры">
        <div className="segmented">
          {categories.map((item) => (
            <button
              className={category === item ? 'selected' : ''}
              type="button"
              key={item}
              onClick={() => onCategory(item)}
            >
              {item}
            </button>
          ))}
        </div>

        <FilterMenu
          icon={Store}
          label="Магазин"
          options={storeOptions}
          value={storeFilter}
          onChange={onStore}
        />

        <FilterMenu
          icon={SlidersHorizontal}
          label="Сортировка"
          options={sortOptions}
          value={sortMode}
          onChange={(value) => onSort(value as SortMode)}
        />
      </section>

      <ProductGrid
        groups={groups}
        emptyText="По фильтрам ничего не найдено"
        cart={cart}
        favoriteSet={favoriteSet}
        onAdd={onAdd}
        onFavorite={onFavorite}
        onOpen={onOpen}
        incremental
      />
    </>
  )
}

function FilterMenu({
  icon: Icon,
  label,
  options,
  value,
  onChange,
}: {
  icon: typeof Home
  label: string
  options: FilterOption[]
  value: string
  onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const selected = options.find((option) => option.value === value) ?? options[0]

  useEffect(() => {
    if (!open) {
      return
    }

    function handlePointerDown(event: PointerEvent) {
      if (menuRef.current?.contains(event.target as Node)) {
        return
      }
      setOpen(false)
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div className={`filter-menu ${open ? 'open' : ''}`} ref={menuRef}>
      <button
        className="filter-trigger"
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={label}
      >
        <Icon size={18} />
        <span>{selected?.label ?? label}</span>
        <ChevronDown size={16} />
      </button>

      {open ? (
        <div className="filter-popover" role="listbox" aria-label={label}>
          {options.map((option) => {
            const selectedOption = option.value === value
            return (
              <button
                className={`filter-option ${selectedOption ? 'selected' : ''}`}
                type="button"
                role="option"
                aria-selected={selectedOption}
                key={option.value}
                onClick={() => {
                  onChange(option.value)
                  setOpen(false)
                }}
              >
                <span>{option.label}</span>
                {selectedOption ? <Check size={16} /> : null}
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

function DiscountsView({
  groups,
  cart,
  favoriteSet,
  onAdd,
  onFavorite,
  onOpen,
}: {
  groups: ProductGroup[]
} & GridActions) {
  return (
    <>
      <section className="discount-strip">
        {groups.slice(0, 3).map((group) => (
          <article key={group.key}>
            <span style={{ background: group.bestOffer.storeAccent }}>-{group.discountPercent}%</span>
            <strong>{group.name}</strong>
            <small>{group.bestOffer.storeName}</small>
          </article>
        ))}
      </section>
      <ProductGrid
        groups={groups}
        emptyText="Скидки не найдены"
        cart={cart}
        favoriteSet={favoriteSet}
        onAdd={onAdd}
        onFavorite={onFavorite}
        onOpen={onOpen}
        incremental
      />
    </>
  )
}

function SearchResultsView({
  query,
  groups,
  status,
  cart,
  favoriteSet,
  onAdd,
  onFavorite,
  onOpen,
}: {
  query: string
  groups: ProductGroup[]
  status: LiveSearchState['status']
} & GridActions) {
  const summary =
    status === 'loading'
      ? 'Ищу в локальном каталоге и Minprice'
      : status === 'error'
        ? 'Live-поиск временно недоступен, попробуй ещё раз'
        : `Найдено ${groups.length} ${pluralize(groups.length, 'товар', 'товара', 'товаров')}`

  return (
    <>
      <section className="search-summary">
        <div>
          <span className="status-pill">Поиск</span>
          <h2>Результаты по запросу «{query}»</h2>
          <p>{summary}</p>
        </div>
      </section>

      <ProductGrid
        groups={groups}
        emptyText={status === 'loading' ? 'Ищу товары' : `По запросу «${query}» ничего не найдено`}
        cart={cart}
        favoriteSet={favoriteSet}
        onAdd={onAdd}
        onFavorite={onFavorite}
        onOpen={onOpen}
      />
    </>
  )
}

function ProductGrid({
  groups,
  cart,
  favoriteSet,
  emptyText,
  incremental = false,
  initialCount = PRODUCT_GRID_INITIAL_COUNT,
  batchSize = PRODUCT_GRID_BATCH_SIZE,
  onAdd,
  onFavorite,
  onOpen,
}: {
  groups: ProductGroup[]
  emptyText?: string
  incremental?: boolean
  initialCount?: number
  batchSize?: number
} & GridActions) {
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const listKey = `${groups.length}:${groups
    .slice(0, initialCount)
    .map((group) => group.key)
    .join('|')}:${groups[groups.length - 1]?.key ?? 'empty'}`
  const resetCount = incremental ? Math.min(initialCount, groups.length) : groups.length
  const [visibleState, setVisibleState] = useState(() => ({ key: listKey, count: resetCount }))
  const visibleCount =
    visibleState.key === listKey ? Math.min(visibleState.count, groups.length) : resetCount
  const visibleGroups = incremental ? groups.slice(0, visibleCount) : groups
  const hasMore = incremental && visibleGroups.length < groups.length

  useEffect(() => {
    if (!hasMore || typeof IntersectionObserver === 'undefined') {
      return
    }

    const target = sentinelRef.current
    if (!target) {
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) {
          return
        }

        setVisibleState((current) => {
          const currentCount = current.key === listKey ? current.count : resetCount
          return {
            key: listKey,
            count: Math.min(currentCount + batchSize, groups.length),
          }
        })
      },
      { rootMargin: '900px 0px 600px 0px' },
    )

    observer.observe(target)

    return () => observer.disconnect()
  }, [batchSize, groups.length, hasMore, listKey, resetCount])

  if (groups.length === 0) {
    return <div className="empty-state">{emptyText ?? 'Нет товаров'}</div>
  }

  return (
    <section className="product-grid" aria-label="Товары">
      {visibleGroups.map((group, index) => (
        <ProductCard
          animationStyle={{ '--delay': `${Math.min(index, 18) * 32}ms` } as CSSProperties}
          cartQuantity={cart[group.bestOffer.id] ?? 0}
          favorite={favoriteSet.has(group.key)}
          group={group}
          key={group.key}
          onAdd={onAdd}
          onFavorite={onFavorite}
          onOpen={onOpen}
        />
      ))}
      {incremental ? (
        <div className="load-more-sentinel" ref={sentinelRef} role="status" aria-live="polite">
          {hasMore ? (
            <button
              className="load-more-button"
              type="button"
              onClick={() =>
                setVisibleState((current) => {
                  const currentCount = current.key === listKey ? current.count : resetCount
                  return {
                    key: listKey,
                    count: Math.min(currentCount + batchSize, groups.length),
                  }
                })
              }
            >
              Показать ещё {Math.min(batchSize, groups.length - visibleGroups.length)}
            </button>
          ) : (
            <span>Показаны все {groups.length} товаров</span>
          )}
        </div>
      ) : null}
    </section>
  )
}

function ProductCard({
  group,
  favorite,
  cartQuantity,
  animationStyle,
  onAdd,
  onFavorite,
  onOpen,
}: {
  group: ProductGroup
  favorite: boolean
  cartQuantity: number
  animationStyle: CSSProperties
} & Pick<GridActions, 'onAdd' | 'onFavorite' | 'onOpen'>) {
  const topOffers = group.offers.slice(0, 3)

  return (
    <article className="product-card" style={animationStyle}>
      <div className="product-image">
        <button className="product-image-action" type="button" onClick={() => onOpen(group.key)}>
          {group.image ? <img src={group.image} alt={group.name} loading="lazy" decoding="async" /> : null}
        </button>
        <div className="product-badges">
          {group.discountPercent > 0 ? <span className="discount-badge">-{group.discountPercent}%</span> : null}
          {group.savings > 0 ? <span className="saving-badge">-{formatMoney(group.savings)}</span> : null}
        </div>
        <button
          className={`icon-button favorite ${favorite ? 'active' : ''}`}
          type="button"
          onClick={() => onFavorite(group.key)}
          aria-label={favorite ? 'Убрать из избранного' : 'В избранное'}
        >
          <Heart size={18} fill={favorite ? 'currentColor' : 'none'} />
        </button>
      </div>

      <div className="product-body">
        <div className="product-meta">
          <span style={{ borderColor: group.bestOffer.storeAccent, color: group.bestOffer.storeAccent }}>
            {group.bestOffer.storeName}
          </span>
          <small>
            <Star size={14} fill="currentColor" /> {group.bestOffer.rating.toFixed(1)}
          </small>
        </div>

        <button className="product-title-button" type="button" onClick={() => onOpen(group.key)}>
          {group.name}
        </button>
        <p>
          {group.unit}
          {group.offers.length > 1 ? `, ${group.offers.length} магазина` : ''}
        </p>

        <div className="price-row">
          <strong>{formatMoney(group.minPrice)}</strong>
          {group.previousMinPrice ? <del>{formatMoney(group.previousMinPrice)}</del> : null}
        </div>

        <ul className="offer-list" aria-label="Цены по магазинам">
          {topOffers.map((offer, index) => (
            <li key={offer.id}>
              <span style={{ color: offer.storeAccent }}>{offer.storeName}</span>
              {index === 0 && group.offers.length > 1 ? <b>MIN</b> : null}
              <strong>{formatMoney(offer.price)}</strong>
            </li>
          ))}
        </ul>

        <div className="card-actions">
          <button className="ghost-action compact-action" type="button" onClick={() => onOpen(group.key)}>
            <BarChart3 size={18} />
            Аналитика
          </button>
          <button className="add-button" type="button" onClick={() => onAdd(group.bestOffer.id)}>
            <ShoppingCart size={18} />
            {cartQuantity > 0 ? `${cartQuantity} в корзине` : 'В корзину'}
          </button>
        </div>
      </div>
    </article>
  )
}

function ProductDetail({
  group,
  cart,
  favorite,
  stores,
  onAdd,
  onBack,
  onFavorite,
}: {
  group: ProductGroup
  cart: Cart
  favorite: boolean
  stores: StoreType[]
  onAdd: (productId: string) => void
  onBack: () => void
  onFavorite: (groupKey: string) => void
}) {
  const offers = sortOffersByPrice(group.offers)
  const offersByStore = new Map(offers.map((offer) => [offer.storeId, offer]))
  const storeRows = stores
    .filter((store) => store.id !== 'minprice')
    .map((store) => ({
      store,
      offer: offersByStore.get(store.id),
    }))

  return (
    <section className="detail-shell">
      <div className="detail-toolbar">
        <button className="ghost-action compact-action" type="button" onClick={onBack}>
          <ChevronLeft size={18} />
          Назад
        </button>
        <button
          className={`ghost-action compact-action ${favorite ? 'favorite-active' : ''}`}
          type="button"
          onClick={() => onFavorite(group.key)}
        >
          <Heart size={18} fill={favorite ? 'currentColor' : 'none'} />
          Избранное
        </button>
      </div>

      <section className="detail-hero">
        <div className="detail-image">
          {group.image ? <img src={group.image} alt={group.name} /> : null}
          <div className="product-badges">
            {group.discountPercent > 0 ? <span className="discount-badge">-{group.discountPercent}%</span> : null}
            {group.savings > 0 ? <span className="saving-badge">-{formatMoney(group.savings)}</span> : null}
          </div>
        </div>

        <div className="detail-summary">
          <span className="status-pill">{group.category}</span>
          <h2>{group.name}</h2>
          <p>{group.unit}</p>
          <div className="price-row detail-price">
            <strong>{formatMoney(group.minPrice)}</strong>
            {group.previousMinPrice ? <del>{formatMoney(group.previousMinPrice)}</del> : null}
          </div>
          <div className="detail-links">
            <span>
              <Store size={16} />
              {offers.length} {pluralize(offers.length, 'магазин', 'магазина', 'магазинов')}
            </span>
            {group.bestOffer.productUrl ? (
              <a href={group.bestOffer.productUrl} target="_blank" rel="noreferrer">
                <ExternalLink size={16} />
                Открыть
              </a>
            ) : null}
          </div>
        </div>
      </section>

      <section className="analytics-grid" aria-label="Аналитика цен">
        <Metric label="Мин. цена" value={formatMoney(group.minPrice)} icon={TrendingDown} tone="green" />
        <Metric label="Средняя" value={formatMoney(group.averagePrice)} icon={LineChart} tone="blue" />
        <Metric label="Разброс" value={formatMoney(group.priceSpread)} icon={ArrowDownUp} tone="orange" />
        <Metric label="Экономия" value={formatMoney(group.savings)} icon={BadgePercent} tone="ink" />
      </section>

      <section className="store-prices-panel">
        <SectionHeader title="Цены по магазинам" />
        <div className="store-price-list">
          {storeRows.map(({ store, offer }) => (
            <article className={`store-price-row ${offer ? '' : 'missing-offer'}`} key={store.id}>
              <div className="store-price-name">
                <span style={{ background: offer?.storeAccent ?? store.accent }}>
                  {store.name.slice(0, 2).toUpperCase()}
                </span>
                <div>
                  <strong>{offer?.storeName ?? store.name}</strong>
                  <small>{offer?.updatedAt ? formatDate(offer.updatedAt) : 'Нет цены в текущем источнике'}</small>
                </div>
                {offer?.id === offers[0]?.id ? <b>MIN</b> : null}
              </div>
              <div className="store-price-value">
                {offer?.oldPrice ? <del>{formatMoney(offer.oldPrice)}</del> : null}
                {offer ? <strong>{formatMoney(offer.price)}</strong> : <span className="missing-price">Нет данных</span>}
              </div>
              {offer ? (
                <button className="add-button compact-add" type="button" onClick={() => onAdd(offer.id)}>
                  <Plus size={18} />
                  {cart[offer.id] ? `${cart[offer.id]} в корзине` : 'Добавить'}
                </button>
              ) : (
                <button className="add-button compact-add" type="button" disabled>
                  Нет цены
                </button>
              )}
            </article>
          ))}
        </div>
      </section>

      <PriceHistoryPanel group={group} />
    </section>
  )
}

function PriceHistoryPanel({ group }: { group: ProductGroup }) {
  const [history, setHistory] = useState<PriceHistoryPayload | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')

  useEffect(() => {
    let cancelled = false

    if (!group.minpriceUuid) {
      return
    }

    async function loadHistory() {
      setStatus('loading')
      try {
        const response = await fetch(`/api/products/${group.minpriceUuid}/price-history`)
        if (!response.ok) {
          throw new Error('history-unavailable')
        }
        const payload = await response.json()
        if (!cancelled) {
          setHistory(payload.history ?? null)
          setStatus('ready')
        }
      } catch {
        if (!cancelled) {
          setStatus('error')
        }
      }
    }

    loadHistory()

    return () => {
      cancelled = true
    }
  }, [group.minpriceUuid])

  const series = useMemo(
    () => (history && history.product_uuid === group.minpriceUuid ? buildHistorySeries(history, group) : []),
    [group, history],
  )
  const trend = useMemo(() => calculateTrend(series), [series])

  return (
    <section className="price-history-card">
      <div className="history-header">
        <div>
          <h2>Динамика цен</h2>
          <p>{group.name}</p>
        </div>
        {trend !== null ? (
          <span className={trend <= 0 ? 'trend-down' : 'trend-up'}>
            {trend <= 0 ? '' : '+'}
            {trend.toFixed(1)}%
          </span>
        ) : null}
      </div>

      {!group.minpriceUuid ? (
        <div className="history-empty">История появится после нескольких живых срезов этого магазина.</div>
      ) : null}

      {group.minpriceUuid && status === 'loading' ? <div className="history-empty">Загружаю историю цен</div> : null}
      {group.minpriceUuid && status === 'error' ? <div className="history-empty">История цен временно недоступна</div> : null}
      {group.minpriceUuid && status === 'ready' && series.length === 0 ? (
        <div className="history-empty">Для этого товара пока нет точек истории.</div>
      ) : null}
      {series.length > 0 ? <PriceChart series={series} /> : null}
    </section>
  )
}

function PriceChart({ series }: { series: HistorySeries[] }) {
  const width = 760
  const height = 292
  const padding = { top: 22, right: 22, bottom: 48, left: 62 }
  const dates = Array.from(new Set(series.flatMap((item) => item.points.map((point) => point.date)))).sort()
  const values = series.flatMap((item) => item.points.map((point) => point.price))
  const minValue = Math.floor(Math.min(...values) / 100) * 100
  const maxValue = Math.ceil(Math.max(...values) / 100) * 100
  const yRange = Math.max(maxValue - minValue, 1)
  const chartWidth = width - padding.left - padding.right
  const chartHeight = height - padding.top - padding.bottom

  function xFor(date: string) {
    const index = dates.indexOf(date)
    const denominator = Math.max(dates.length - 1, 1)
    return padding.left + (index / denominator) * chartWidth
  }

  function yFor(price: number) {
    return padding.top + ((maxValue - price) / yRange) * chartHeight
  }

  const yTicks = Array.from({ length: 5 }, (_, index) => Math.round(minValue + (yRange / 4) * index)).reverse()
  const xTicks = dates.filter((_, index) => index % Math.max(1, Math.floor(dates.length / 5)) === 0).slice(0, 6)

  return (
    <div className="chart-wrap">
      <svg className="price-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="График цен">
        {yTicks.map((tick) => {
          const y = yFor(tick)
          return (
            <g key={tick}>
              <line x1={padding.left} x2={width - padding.right} y1={y} y2={y} />
              <text x={padding.left - 12} y={y + 4} textAnchor="end">
                {formatMoneyCompact(tick)}
              </text>
            </g>
          )
        })}

        {series.map((item) => {
          const points = item.points.map((point) => `${xFor(point.date)},${yFor(point.price)}`).join(' ')
          const lastPoint = item.points[item.points.length - 1]
          return (
            <g key={item.name}>
              <polyline className="chart-line" points={points} stroke={item.color} pathLength={1} />
              {lastPoint ? (
                <circle className="chart-dot" cx={xFor(lastPoint.date)} cy={yFor(lastPoint.price)} r="4" fill={item.color} />
              ) : null}
            </g>
          )
        })}

        {xTicks.map((date) => (
          <text key={date} className="x-label" x={xFor(date)} y={height - 18} textAnchor="middle">
            {formatShortDate(date)}
          </text>
        ))}
      </svg>

      <div className="chart-legend">
        {series.slice(0, 6).map((item) => (
          <span key={item.name}>
            <i style={{ background: item.color }} />
            {item.name}
          </span>
        ))}
      </div>
    </div>
  )
}

function CartView({
  products,
  cart,
  total,
  savings,
  onQuantity,
}: {
  products: Product[]
  cart: Cart
  total: number
  savings: number
  onQuantity: (productId: string, quantity: number) => void
}) {
  if (products.length === 0) {
    return <div className="empty-state">Корзина пустая</div>
  }

  return (
    <section className="cart-layout">
      <div className="cart-list">
        {products.map((product) => (
          <article className="cart-row" key={product.id}>
            <img src={product.image} alt={product.name} />
            <div>
              <span>{product.storeName}</span>
              <strong>{product.name}</strong>
              <small>
                {formatMoney(product.price)} за {product.unit}
              </small>
            </div>
            <div className="stepper">
              <button type="button" onClick={() => onQuantity(product.id, cart[product.id] - 1)} aria-label="Уменьшить">
                <Minus size={16} />
              </button>
              <b>{cart[product.id]}</b>
              <button type="button" onClick={() => onQuantity(product.id, cart[product.id] + 1)} aria-label="Увеличить">
                <Plus size={16} />
              </button>
            </div>
            <strong>{formatMoney(product.price * cart[product.id])}</strong>
            <button className="icon-button" type="button" onClick={() => onQuantity(product.id, 0)} aria-label="Удалить">
              <Trash2 size={18} />
            </button>
          </article>
        ))}
      </div>

      <aside className="checkout-panel">
        <span>Итого</span>
        <strong>{formatMoney(total)}</strong>
        <p>Экономия {formatMoney(savings)}</p>
        <button className="primary-action" type="button">
          <ShoppingCart size={18} />
          Оформить
        </button>
      </aside>
    </section>
  )
}

function Metric({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string
  value: string
  icon: typeof Home
  tone: 'green' | 'blue' | 'orange' | 'ink'
}) {
  return (
    <article className={`metric ${tone}`}>
      <Icon size={20} />
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  )
}

function SectionHeader({
  title,
  action,
  onAction,
}: {
  title: string
  action?: string
  onAction?: () => void
}) {
  return (
    <div className="section-header">
      <h2>{title}</h2>
      {action ? (
        <button type="button" onClick={onAction}>
          {action}
        </button>
      ) : null}
    </div>
  )
}

function buildHistorySeries(history: PriceHistoryPayload, group: ProductGroup): HistorySeries[] {
  const offerByStoreName = new Map(group.offers.map((offer) => [normalizeStoreName(offer.storeName), offer]))
  const fallbackColors = ['#0ea5e9', '#22c55e', '#f59e0b', '#6366f1', '#ef4444', '#14b8a6']

  return history.stores
    .map((store, index) => {
      const daily = new Map<string, { date: string; price: number; datetime?: string }>()
      for (const point of store.prices ?? []) {
        if (!point.price || point.in_stock === false) {
          continue
        }
        const existing = daily.get(point.date)
        if (!existing || String(point.datetime ?? '') > String(existing.datetime ?? '')) {
          daily.set(point.date, {
            date: point.date,
            datetime: point.datetime,
            price: Math.round(point.price),
          })
        }
      }

      const points = [...daily.values()].sort((a, b) => a.date.localeCompare(b.date))
      const displayName = cleanHistoryStoreName(store.store_name)
      const offer = offerByStoreName.get(normalizeStoreName(displayName))

      return {
        name: displayName,
        color: offer?.storeAccent ?? fallbackColors[index % fallbackColors.length],
        points,
      }
    })
    .filter((item) => item.points.length > 1)
    .slice(0, 6)
}

function calculateTrend(series: HistorySeries[]) {
  const dates = Array.from(new Set(series.flatMap((item) => item.points.map((point) => point.date)))).sort()
  const firstDate = dates[0]
  const lastDate = dates[dates.length - 1]
  if (!firstDate || !lastDate || firstDate === lastDate) {
    return null
  }

  const firstPrice = minPriceOnDate(series, firstDate)
  const lastPrice = minPriceOnDate(series, lastDate)
  if (!firstPrice || !lastPrice) {
    return null
  }

  return ((lastPrice - firstPrice) / firstPrice) * 100
}

function minPriceOnDate(series: HistorySeries[], date: string) {
  const prices = series.flatMap((item) => item.points.filter((point) => point.date === date).map((point) => point.price))
  return prices.length > 0 ? Math.min(...prices) : null
}

function cleanHistoryStoreName(name: string) {
  return name.replace(/\s+Astana$/i, '').replace(/\s+Астана$/i, '').trim()
}

function normalizeStoreName(name: string) {
  return cleanHistoryStoreName(name).toLowerCase().replace(/\s+/g, ' ')
}

function sortProductGroups(groups: ProductGroup[], sortMode: SortMode) {
  return [...groups].sort((a, b) => {
    if (sortMode === 'price-asc') {
      return a.minPrice - b.minPrice
    }
    if (sortMode === 'price-desc') {
      return b.minPrice - a.minPrice
    }
    if (sortMode === 'rating') {
      return b.bestOffer.rating - a.bestOffer.rating
    }
    return b.savings - a.savings || b.discountPercent - a.discountPercent || b.offers.length - a.offers.length
  })
}

function pageTitle(page: Page) {
  const titles: Record<Page, string> = {
    home: 'Главная',
    catalog: 'Каталог',
    discounts: 'Скидки',
    favorites: 'Избранное',
    cart: 'Корзина',
  }
  return titles[page]
}

function coverageLabel(coverage: StoreType['coverage']) {
  const labels: Record<StoreType['coverage'], string> = {
    catalog: 'Каталог',
    promo: 'Акции',
    'requires-address': 'Адрес',
    'requires-location': 'Гео',
    'city-check': 'Проверка',
    'needs-local-feed': 'Фид',
    aggregator: 'Агрегатор',
  }
  return labels[coverage]
}

function formatMoney(value: number) {
  return new Intl.NumberFormat('ru-KZ', {
    style: 'currency',
    currency: 'KZT',
    maximumFractionDigits: 0,
  }).format(value)
}

function formatMoneyCompact(value: number) {
  return `${new Intl.NumberFormat('ru-KZ', { maximumFractionDigits: 0 }).format(value)} ₸`
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('ru-KZ', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(value))
}

function formatShortDate(value: string) {
  return new Intl.DateTimeFormat('ru-KZ', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${value}T00:00:00`))
}

function pluralize(value: number, one: string, few: string, many: string) {
  const mod10 = value % 10
  const mod100 = value % 100
  if (mod10 === 1 && mod100 !== 11) {
    return one
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return few
  }
  return many
}

export default App
