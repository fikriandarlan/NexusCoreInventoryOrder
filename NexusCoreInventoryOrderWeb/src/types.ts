export interface User {
  id: string;
  full_name: string;
  email: string;
  role: 'admin' | 'user';
  created_at: string;
}

export interface Category {
  id: number;
  name: string;
  description: string;
}

export interface Product {
  id: string;
  category_id: number | null;
  category_name?: string;
  sku: string;
  name: string;
  description: string;
  price: number;
  stock: number;
  is_active: boolean;
}

export interface OrderItem {
  id: string;
  product_id: string;
  product_name: string;
  product_sku: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

export interface Order {
  id: string;
  user_id: string;
  order_number: string;
  total_amount: number;
  status: 'PENDING' | 'PAID' | 'SHIPPED' | 'COMPLETED' | 'CANCELLED';
  notes: string;
  items?: OrderItem[];
  created_at: string;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  error?: unknown;
}
