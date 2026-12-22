package services

import (
	"context"
	"fmt"
	"time"

	"github.com/traceiq/orderdemo/models"
	"github.com/traceiq/orderdemo/repositories"
)

type OrderService interface {
	GetOrder(ctx context.Context, id string) (*models.OrderResponse, error)
	CreateOrder(ctx context.Context, req models.CreateOrderRequest) (*models.OrderResponse, error)
}

type OrderServiceImpl struct {
	repo     repositories.OrderRepository
	eventsCh chan<- models.OrderCreatedEvent
}

func NewOrderService(
	repo repositories.OrderRepository,
	eventsCh chan<- models.OrderCreatedEvent,
) OrderService {
	return &OrderServiceImpl{
		repo:     repo,
		eventsCh: eventsCh,
	}
}

func (s *OrderServiceImpl) GetOrder(ctx context.Context, id string) (*models.OrderResponse, error) {
	order, err := s.repo.FindByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if order == nil {
		return nil, nil
	}
	return &models.OrderResponse{
		ID:          order.ID,
		CustomerID:  order.CustomerID,
		TotalAmount: order.TotalAmount,
		Status:      order.Status,
	}, nil
}

func (s *OrderServiceImpl) CreateOrder(
	ctx context.Context,
	req models.CreateOrderRequest,
) (*models.OrderResponse, error) {
	opCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()

	if err := s.validateOrder(req); err != nil {
		return nil, err
	}

	order := &models.Order{
		BaseEntity: models.BaseEntity{
			ID:        fmt.Sprintf("ord-%d", time.Now().UnixNano()),
			CreatedAt: time.Now().UTC(),
		},
		CustomerID:  req.CustomerID,
		TotalAmount: req.Amount,
		Status:      "PENDING",
		Items: []models.OrderItem{
			{SKU: req.SKU, Quantity: req.Quantity, Price: req.Amount},
		},
	}

	if err := s.repo.SaveOrder(opCtx, order); err != nil {
		return nil, err
	}

	// Non-blocking publish to async goroutine worker via channel
	select {
	case s.eventsCh <- models.OrderCreatedEvent{
		OrderID:    order.ID,
		CustomerID: order.CustomerID,
		Amount:     order.TotalAmount,
	}:
	default:
	}

	return &models.OrderResponse{
		ID:          order.ID,
		CustomerID:  order.CustomerID,
		TotalAmount: order.TotalAmount,
		Status:      order.Status,
	}, nil
}

func (s *OrderServiceImpl) validateOrder(req models.CreateOrderRequest) error {
	if req.CustomerID == "" || req.Amount <= 0 {
		return fmt.Errorf("invalid order request")
	}
	return nil
}
