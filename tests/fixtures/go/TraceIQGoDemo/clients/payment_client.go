package clients

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"time"
)

type PaymentGateway interface {
	Charge(ctx context.Context, customerID string, amount float64) (bool, error)
	NotifyWebhook(ctx context.Context, endpoint string, payload []byte) error
}

type HttpPaymentClient struct {
	client *http.Client
}

func NewHttpPaymentClient() *HttpPaymentClient {
	return &HttpPaymentClient{
		client: &http.Client{Timeout: 5 * time.Second},
	}
}

func (p *HttpPaymentClient) Charge(ctx context.Context, customerID string, amount float64) (bool, error) {
	body, _ := json.Marshal(map[string]any{
		"customer_id": customerID,
		"amount":      amount,
	})
	req, err := http.NewRequestWithContext(
		ctx,
		http.MethodPost,
		"https://payments.example.com/v1/charges",
		bytes.NewReader(body),
	)
	if err != nil {
		return false, err
	}
	resp, err := p.client.Do(req)
	if err != nil {
		return false, err
	}
	defer resp.Body.Close()
	return resp.StatusCode == http.StatusOK, nil
}

func (p *HttpPaymentClient) NotifyWebhook(ctx context.Context, dynamicWebhookURL string, payload []byte) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, dynamicWebhookURL, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	_, err = p.client.Do(req)
	return err
}
