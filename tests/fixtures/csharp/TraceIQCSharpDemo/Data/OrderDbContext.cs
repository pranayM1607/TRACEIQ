using TraceIQCSharpDemo.Models;

namespace TraceIQCSharpDemo.Data;

public class OrderDbContext : DbContext
{
    public DbSet<Order> Orders { get; set; } = new();
    public DbSet<OrderItem> OrderItems { get; set; } = new();

    public OrderDbContext() { }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Order>()
            .HasMany(o => o.Items)
            .WithOne(i => i.Order)
            .HasForeignKey(i => i.OrderId);
    }
}
