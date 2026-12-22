package main

import (
	"context"
	"log"
	"net/http"
	"os"

	"github.com/gin-gonic/gin"
	kafkago "github.com/segmentio/kafka-go"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"

	"github.com/traceiq/orderdemo/clients"
	"github.com/traceiq/orderdemo/handlers"
	"github.com/traceiq/orderdemo/middleware"
	"github.com/traceiq/orderdemo/models"
	"github.com/traceiq/orderdemo/repositories"
	"github.com/traceiq/orderdemo/services"
	"github.com/traceiq/orderdemo/workers"
)

func main() {
	dsn := os.Getenv("DATABASE_URL")
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{})
	if err != nil {
		log.Fatalf("db init: %v", err)
	}
	_ = db.AutoMigrate(&models.Order{}, &models.OrderItem{})

	eventsCh := make(chan models.OrderCreatedEvent, 32)
	paymentClient := clients.NewHttpPaymentClient()
	kafkaWriter := &kafkago.Writer{Addr: kafkago.TCP("localhost:9092")}

	orderRepo := repositories.NewGormOrderRepository(db)
	orderSvc := services.NewOrderService(orderRepo, eventsCh)
	orderHandler := handlers.NewOrderHandler(orderSvc)
	orderWorker := workers.NewOrderNotificationWorker(eventsCh, paymentClient, kafkaWriter)

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go orderWorker.Start(ctx)

	router := gin.New()
	router.Use(middleware.RequestAuditMiddleware())

	router.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})

	api := router.Group("/api/v1", middleware.AuthGuardMiddleware())
	{
		api.GET("/orders/:id", orderHandler.GetOrder)
		api.POST(
			"/orders",
			orderHandler.CreateOrder,
		)
	}

	_ = router.Run(":8080")
}
