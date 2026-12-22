using System.Net.Http.Json;

namespace TraceIQCSharpDemo.Services;

public interface IPaymentGatewayClient
{
    Task<bool> ChargeAsync(string customerId, decimal amount, CancellationToken ct = default);
    Task<bool> SendWebhookAsync(string dynamicWebhookUrl, CancellationToken ct = default);
}

public class PaymentGatewayClient : IPaymentGatewayClient
{
    private readonly HttpClient _httpClient;

    public PaymentGatewayClient(HttpClient httpClient)
    {
        _httpClient = httpClient;
    }

    public async Task<bool> ChargeAsync(string customerId, decimal amount, CancellationToken ct = default)
    {
        var payload = new { customerId, amount };
        var response = await _httpClient.PostAsJsonAsync("https://api.payments.example.com/v1/charges", payload, ct);
        return response.IsSuccessStatusCode;
    }

    public async Task<bool> SendWebhookAsync(string dynamicWebhookUrl, CancellationToken ct = default)
    {
        var response = await _httpClient.GetAsync(dynamicWebhookUrl, ct);
        return response.IsSuccessStatusCode;
    }
}
