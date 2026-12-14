'use client'

import { createContext, useContext, useReducer, useEffect, useState, type ReactNode } from 'react'
import type { CartItem } from './types'
import { readAquariumQuotes, type AquariumQuote } from './aquarium-quote'

interface CartState {
  items: CartItem[]
  isOpen: boolean
}

type CartAction =
  | { type: 'ADD_ITEM'; payload: CartItem }
  | { type: 'REMOVE_ITEM'; payload: string }
  | { type: 'UPDATE_QUANTITY'; payload: { id: string; quantity: number } }
  | { type: 'CLEAR_CART' }
  | { type: 'TOGGLE_CART' }
  | { type: 'OPEN_CART' }
  | { type: 'CLOSE_CART' }
  | { type: 'LOAD_CART'; payload: CartItem[] }

interface CartContextType {
  aquariumQuotes: AquariumQuote[]
  addAquariumQuote: (quote: AquariumQuote) => void
  updateAquariumQuote: (quote: AquariumQuote) => void
  removeAquariumQuote: (id: string) => void
  items: CartItem[]
  isOpen: boolean
  addItem: (item: Omit<CartItem, 'quantity'> & { quantity?: number }) => void
  removeItem: (id: string) => void
  updateQuantity: (id: string, quantity: number) => void
  clearCart: () => void
  toggleCart: () => void
  openCart: () => void
  closeCart: () => void
  totalItems: number
  subtotal: number
}

const CartContext = createContext<CartContextType | undefined>(undefined)

const CART_STORAGE_KEY = 'acuario-cart'
const QUOTES_STORAGE_KEY = 'acuario-cart-quotes'

function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case 'ADD_ITEM': {
      const existingIndex = state.items.findIndex(
        (item) => item.id === action.payload.id && item.type === action.payload.type
      )
      if (existingIndex >= 0) {
        const newItems = [...state.items]
        const newQuantity = newItems[existingIndex].quantity + action.payload.quantity
        newItems[existingIndex] = {
          ...newItems[existingIndex],
          quantity: Math.min(newQuantity, newItems[existingIndex].stock),
        }
        return { ...state, items: newItems }
      }
      return { ...state, items: [...state.items, action.payload] }
    }
    case 'REMOVE_ITEM':
      return {
        ...state,
        items: state.items.filter((item) => item.id !== action.payload),
      }
    case 'UPDATE_QUANTITY': {
      const { id, quantity } = action.payload
      if (quantity <= 0) {
        return {
          ...state,
          items: state.items.filter((item) => item.id !== id),
        }
      }
      return {
        ...state,
        items: state.items.map((item) =>
          item.id === id ? { ...item, quantity: Math.min(quantity, item.stock) } : item
        ),
      }
    }
    case 'CLEAR_CART':
      return { ...state, items: [] }
    case 'TOGGLE_CART':
      return { ...state, isOpen: !state.isOpen }
    case 'OPEN_CART':
      return { ...state, isOpen: true }
    case 'CLOSE_CART':
      return { ...state, isOpen: false }
    case 'LOAD_CART':
      return { ...state, items: action.payload }
    default:
      return state
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(cartReducer, { items: [], isOpen: false })

  const [aquariumQuotes, setAquariumQuotes] = useState<AquariumQuote[]>([])
  const [quotesLoaded, setQuotesLoaded] = useState(false)

  useEffect(() => {
    try { setAquariumQuotes(readAquariumQuotes(localStorage.getItem(QUOTES_STORAGE_KEY))) }
    catch { /* El almacenamiento está bloqueado. */ }
    setQuotesLoaded(true)
  }, [])
  useEffect(() => {
    if (!quotesLoaded) return
    try { localStorage.setItem(QUOTES_STORAGE_KEY, JSON.stringify(aquariumQuotes)) }
    catch { /* El almacenamiento está bloqueado. */ }
  }, [aquariumQuotes, quotesLoaded])

  function addAquariumQuote(quote: AquariumQuote) {
    setAquariumQuotes((current) => [...current, quote])
    dispatch({ type: 'OPEN_CART' })
  }

  function updateAquariumQuote(quote: AquariumQuote) {
    setAquariumQuotes((current) => current.map((item) => item.id === quote.id ? quote : item))
  }

  function removeAquariumQuote(id: string) {
    setAquariumQuotes((current) => current.filter((quote) => quote.id !== id))
  }

  // Load cart from localStorage on mount
  useEffect(() => {
    try {
      const savedCart = localStorage.getItem(CART_STORAGE_KEY)
      if (savedCart) {
        const items = JSON.parse(savedCart) as CartItem[]
        dispatch({ type: 'LOAD_CART', payload: items })
      }
    } catch {
      // Ignore errors
    }
  }, [])

  // Save cart to localStorage whenever items change
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state.items))
    } catch {
      // Ignore errors
    }
  }, [state.items])

  const addItem = (item: Omit<CartItem, 'quantity'> & { quantity?: number }) => {
    dispatch({ type: 'ADD_ITEM', payload: { ...item, quantity: item.quantity ?? 1 } })
  }

  const removeItem = (id: string) => {
    dispatch({ type: 'REMOVE_ITEM', payload: id })
  }

  const updateQuantity = (id: string, quantity: number) => {
    dispatch({ type: 'UPDATE_QUANTITY', payload: { id, quantity } })
  }

  const clearCart = () => {
    dispatch({ type: 'CLEAR_CART' })
  }

  const toggleCart = () => {
    dispatch({ type: 'TOGGLE_CART' })
  }

  const openCart = () => {
    dispatch({ type: 'OPEN_CART' })
  }

  const closeCart = () => {
    dispatch({ type: 'CLOSE_CART' })
  }

  const totalItems = state.items.reduce((sum, item) => sum + item.quantity, aquariumQuotes.length)
  const subtotal = state.items.reduce((sum, item) => sum + item.price * item.quantity, 0)

  return (
    <CartContext.Provider
      value={{
        items: state.items,
        aquariumQuotes,
        addAquariumQuote,
        updateAquariumQuote,
        removeAquariumQuote,
        isOpen: state.isOpen,
        addItem,
        removeItem,
        updateQuantity,
        clearCart,
        toggleCart,
        openCart,
        closeCart,
        totalItems,
        subtotal,
      }}
    >
      {children}
    </CartContext.Provider>
  )
}

export function useCart() {
  const context = useContext(CartContext)
  if (context === undefined) {
    throw new Error('useCart must be used within a CartProvider')
  }
  return context
}
