using TraceIQCSharpDemo.Data;
using TraceIQCSharpDemo.Models;

namespace TraceIQCSharpDemo.Messaging;

public class OrderCreatedConsumer : IConsumer<OrderCreatedEvent>
{
    public Task Consume(ConsumeContext<OrderCreatedEvent> context)
    {
        var msg = context.Message;
        if (msg.TotalAmount > 5000m)
        {
            Console.WriteLine($"High value order received: {msg.OrderId}");
        }
        return Task.CompletedTask;
    }
}
