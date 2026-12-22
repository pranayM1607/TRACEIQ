using TraceIQCSharpDemo.Models;

namespace TraceIQCSharpDemo.Repositories;

public interface IRepository<TEntity, in TKey> where TEntity : class
{
    Task<TEntity?> GetByIdAsync(TKey id, CancellationToken ct = default);
}

public interface IOrderRepository : IRepository<Order, Guid>
{
    Task AddOrderAsync(Order order, CancellationToken ct = default);
}
