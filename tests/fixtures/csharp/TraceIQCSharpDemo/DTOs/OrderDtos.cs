namespace TraceIQCSharpDemo.DTOs;

public record OrderDto(Guid Id, string CustomerId, decimal TotalAmount, string Status);

public class PagedResult<T>
{
    public IReadOnlyList<T> Items { get; init; } = Array.Empty<T>();
    public int TotalCount { get; init; }
}

public class BillingOptions
{
    public const string SectionName = "Billing";
    public string DefaultCurrency { get; set; } = "USD";
    public decimal MaxSingleOrderAmount { get; set; } = 10000m;
}
