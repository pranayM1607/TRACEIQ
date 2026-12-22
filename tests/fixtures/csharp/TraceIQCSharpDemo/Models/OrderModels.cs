using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace TraceIQCSharpDemo.Models;

public enum OrderStatus
{
    Pending = 0,
    Paid = 1,
    Failed = 2
}

public readonly struct Money
{
    public decimal Amount { get; }
    public string Currency { get; }

    public Money(decimal amount, string currency)
    {
        Amount = amount;
        Currency = currency;
    }
}

public record CreateOrderRequest(string CustomerId, decimal TotalAmount, string Currency);

public record OrderCreatedEvent(Guid OrderId, string CustomerId, decimal TotalAmount);

[Table("Orders")]
public class Order
{
    [Key]
    public Guid Id { get; set; }

    [Required]
    public string CustomerId { get; set; } = string.Empty;

    public decimal TotalAmount { get; set; }

    public OrderStatus Status { get; set; }

    public List<OrderItem> Items { get; set; } = new();

    public class AuditEntry
    {
        public DateTime TimestampUtc { get; set; } = DateTime.UtcNow;
        public string Note { get; set; } = string.Empty;
    }
}

[Table("OrderItems")]
public class OrderItem
{
    [Key]
    public Guid Id { get; set; }

    public Guid OrderId { get; set; }

    [ForeignKey(nameof(OrderId))]
    public Order? Order { get; set; }

    public string Sku { get; set; } = string.Empty;
}
