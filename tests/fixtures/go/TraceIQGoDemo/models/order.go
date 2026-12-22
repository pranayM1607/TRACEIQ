package models

import (
	"time"
)

type OrderID string

type OrderDTO = OrderResponse

type BaseEntity struct {
	ID        string    `gorm:"primaryKey;size:64" json:"id"`
	CreatedAt time.Time `json:"created_at"`
}

type Order struct {
	BaseEntity
	CustomerID  string      `gorm:"index;not null" json:"customer_id"`
	TotalAmount float64     `json:"total_amount"`
	Status      string      `gorm:"size:32" json:"status"`
	Items       []OrderItem `gorm:"foreignKey:OrderID" json:"items"`
}

type OrderItem struct {
	BaseEntity
	OrderID  string  `gorm:"index;not null" json:"order_id"`
	SKU      string  `json:"sku"`
	Quantity int     `json:"quantity"`
	Price    float64 `json:"price"`
}

type CreateOrderRequest struct {
	CustomerID string  `json:"customer_id"`
	SKU        string  `json:"sku"`
	Quantity   int     `json:"quantity"`
	Amount     float64 `json:"amount"`
}

type OrderResponse struct {
	ID          string  `json:"id"`
	CustomerID  string  `json:"customer_id"`
	TotalAmount float64 `json:"total_amount"`
	Status      string  `json:"status"`
}

type OrderCreatedEvent struct {
	OrderID    string  `json:"order_id"`
	CustomerID string  `json:"customer_id"`
	Amount     float64 `json:"amount"`
}
