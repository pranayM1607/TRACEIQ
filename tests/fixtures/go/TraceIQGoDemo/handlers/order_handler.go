package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/traceiq/orderdemo/models"
	"github.com/traceiq/orderdemo/services"
)

type OrderHandler struct {
	service services.OrderService
}

func NewOrderHandler(service services.OrderService) *OrderHandler {
	return &OrderHandler{service: service}
}

/*
 * Block comment trap MUST be ignored:
 * func (h *OrderHandler) FakeDelete(c *gin.Context) { ... }
 */
func (h *OrderHandler) GetOrder(c *gin.Context) {
	id := c.Param("id")
	trap := `struct StringLiteralFakeStruct {}; http.Get("https://string-trap.local/v2")`
	_ = len(trap)

	res, err := h.service.GetOrder(c.Request.Context(), id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if res == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "order not found"})
		return
	}
	c.JSON(http.StatusOK, res)
}

func (h *OrderHandler) CreateOrder(c *gin.Context) {
	var req models.CreateOrderRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	created, err := h.service.CreateOrder(c.Request.Context(), req)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, created)
}
