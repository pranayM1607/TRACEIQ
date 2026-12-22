package workers

import (
	"context"
	"encoding/json"
	"log"
	"sync"

	kafkago "github.com/segmentio/kafka-go"

	"github.com/traceiq/orderdemo/clients"
	"github.com/traceiq/orderdemo/models"
)

type OrderNotificationWorker struct {
	eventsCh      <-chan models.OrderCreatedEvent
	paymentClient *clients.HttpPaymentClient
	kafkaWriter   *kafkago.Writer
	mu            sync.Mutex
	wg            sync.WaitGroup
}

func NewOrderNotificationWorker(
	eventsCh <-chan models.OrderCreatedEvent,
	paymentClient *clients.HttpPaymentClient,
	kafkaWriter *kafkago.Writer,
) *OrderNotificationWorker {
	return &OrderNotificationWorker{
		eventsCh:      eventsCh,
		paymentClient: paymentClient,
		kafkaWriter:   kafkaWriter,
	}
}

func (w *OrderNotificationWorker) Start(ctx context.Context) {
	w.wg.Add(1)
	defer w.wg.Done()

	for {
		select {
		case <-ctx.Done():
			return
		case evt, ok := <-w.eventsCh:
			if !ok {
				return
			}
			w.handleEvent(ctx, evt)
		}
	}
}

func (w *OrderNotificationWorker) handleEvent(ctx context.Context, evt models.OrderCreatedEvent) {
	w.mu.Lock()
	defer w.mu.Unlock()

	if _, err := w.paymentClient.Charge(ctx, evt.CustomerID, evt.Amount); err != nil {
		log.Printf("async payment error: %v", err)
	}
	payload, _ := json.Marshal(evt)
	_ = w.kafkaWriter.WriteMessages(ctx, kafkago.Message{
		Topic: "orders.notifications",
		Value: payload,
	})
}
