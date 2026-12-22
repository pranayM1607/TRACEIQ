using Microsoft.Extensions.Options;
using TraceIQCSharpDemo.Data;
using TraceIQCSharpDemo.DTOs;
using TraceIQCSharpDemo.Models;
using TraceIQCSharpDemo.Repositories;

namespace TraceIQCSharpDemo.Services;

public interface IOrderService
{
    Task<OrderDto?> GetOrderAsync(Guid id, CancellationToken ct = default);
    Task<OrderDto> CreateOrderAsync(CreateOrderRequest request, CancellationToken ct = default);
}

public class OrderService : IOrderService
{
    private readonly IOrderRepository _repository;
    private readonly IPaymentGatewayClient _paymentClient;
    private readonly IPublishEndpoint _publishEndpoint;
    private readonly IOptions<BillingOptions> _billingOptions;

    public OrderService(
        IOrderRepository repository,
        IPaymentGatewayClient paymentClient,
        IPublishEndpoint publishEndpoint,
        IOptions<BillingOptions> billingOptions)
    {
        _repository = repository;
        _paymentClient = paymentClient;
        _publishEndpoint = publishEndpoint;
        _billingOptions = billingOptions;
    }

    public async Task<OrderDto?> GetOrderAsync(Guid id, CancellationToken ct = default)
    {
        var order = await _repository.GetByIdAsync(id, ct);
        if (order == null)
        {
            return null;
        }
        return new OrderDto(order.Id, order.CustomerId, order.TotalAmount, order.Status.ToString());
    }

    public async Task<OrderDto> CreateOrderAsync(CreateOrderRequest request, CancellationToken ct = default)
    {
        ValidateOrder(request);
        try
        {
            var paid = await _paymentClient.ChargeAsync(request.CustomerId, request.TotalAmount, ct);
            var entity = new Order
            {
                Id = Guid.NewGuid(),
                CustomerId = request.CustomerId,
                TotalAmount = request.TotalAmount,
                Status = paid ? OrderStatus.Paid : OrderStatus.Failed,
            };

            await _repository.AddOrderAsync(entity, ct);
            await _publishEndpoint.Publish(
                new OrderCreatedEvent(entity.Id, entity.CustomerId, entity.TotalAmount),
                ct
            );

            return new OrderDto(entity.Id, entity.CustomerId, entity.TotalAmount, entity.Status.ToString());
        }
        catch (Exception ex)
        {
            throw new InvalidOperationException($"Order creation failed: {ex.Message}", ex);
        }
    }

    private void ValidateOrder(CreateOrderRequest request)
    {
        if (request.TotalAmount <= 0 || request.TotalAmount > _billingOptions.Value.MaxSingleOrderAmount)
        {
            throw new ArgumentOutOfRangeException(nameof(request.TotalAmount));
        }
    }
}
