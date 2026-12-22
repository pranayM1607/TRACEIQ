using TraceIQCSharpDemo.Data;
using TraceIQCSharpDemo.DTOs;
using TraceIQCSharpDemo.Middleware;
using TraceIQCSharpDemo.Models;
using TraceIQCSharpDemo.Repositories;
using TraceIQCSharpDemo.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.Configure<BillingOptions>(
    builder.Configuration.GetSection(BillingOptions.SectionName)
);
builder.Services.AddDbContext<OrderDbContext>(options =>
    options.UseNpgsql("Host=localhost;Database=orders_db")
);
builder.Services.AddScoped<IOrderRepository, OrderRepository>();
builder.Services.AddScoped<IOrderService, OrderService>();
builder.Services.AddSingleton<IPublishEndpoint, NoopPublishEndpoint>();
builder.Services.AddHttpClient<IPaymentGatewayClient, PaymentGatewayClient>(client =>
{
    client.BaseAddress = new Uri("https://billing.internal.example.com");
});
builder.Services.AddControllers();

var app = builder.Build();

app.UseHttpsRedirection();
app.UseRouting();
app.UseAuthentication();
app.UseAuthorization();
app.UseMiddleware<RequestAuditMiddleware>();

app.MapControllers();

app.MapGet("/health", () => Results.Ok(new { status = "healthy" }));
app.MapPost("/api/minimal/orders", async (IOrderService orderService, CreateOrderRequest request, CancellationToken ct) =>
{
    var created = await orderService.CreateOrderAsync(request, ct);
    return Results.Created($"/api/orders/{created.Id}", created);
});

app.Run();
