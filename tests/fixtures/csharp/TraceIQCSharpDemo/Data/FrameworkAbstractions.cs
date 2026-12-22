using Microsoft.Extensions.DependencyInjection;

namespace TraceIQCSharpDemo.Data;

// Lightweight offline compile-time abstractions mirroring EF Core and MassTransit contracts
public class DbContextOptions<TContext> where TContext : DbContext { }

public class DbContextOptionsBuilder
{
    public DbContextOptionsBuilder UseNpgsql(string connectionString) => this;
}

public class DbContext
{
    public DbContext() { }
    public DbContext(DbContextOptions options) { }
    protected virtual void OnModelCreating(ModelBuilder modelBuilder) { }
    public virtual Task<int> SaveChangesAsync(CancellationToken ct = default) => Task.FromResult(1);
}

public class DbContextOptions { }

public class DbSet<TEntity> : List<TEntity> where TEntity : class
{
    public Task AddAsync(TEntity entity, CancellationToken ct = default)
    {
        Add(entity);
        return Task.CompletedTask;
    }

    public IQueryable<TEntity> Include<TProp>(Func<TEntity, TProp> nav) => this.AsQueryable();

    public Task<TEntity?> FirstOrDefaultAsync(Func<TEntity, bool> predicate, CancellationToken ct = default)
        => Task.FromResult(this.FirstOrDefault(predicate));
}

public class ModelBuilder
{
    public EntityTypeBuilder<T> Entity<T>() where T : class => new();
}

public class EntityTypeBuilder<T> where T : class
{
    public ReferenceNavigationBuilder<T, TRel> HasOne<TRel>(Func<T, TRel?> nav) => new();
    public CollectionNavigationBuilder<T, TRel> HasMany<TRel>(Func<T, IEnumerable<TRel>> nav) => new();
}

public class ReferenceNavigationBuilder<T, TRel>
{
    public CollectionNavigationBuilder<TRel, T> WithMany(Func<TRel, IEnumerable<T>> nav) => new();
    public ReferenceNavigationBuilder<T, TRel> HasForeignKey(Func<T, object> fk) => this;
}

public class CollectionNavigationBuilder<T, TRel>
{
    public ReferenceNavigationBuilder<TRel, T> WithOne(Func<TRel, T?> nav) => new();
    public CollectionNavigationBuilder<T, TRel> HasForeignKey(Func<TRel, object> fk) => this;
}

public interface IPublishEndpoint
{
    Task Publish<TMessage>(TMessage message, CancellationToken ct = default) where TMessage : class;
}

public interface ConsumeContext<out TMessage> where TMessage : class
{
    TMessage Message { get; }
}

public interface IConsumer<in TMessage> where TMessage : class
{
    Task Consume(ConsumeContext<TMessage> context);
}

public class NoopPublishEndpoint : IPublishEndpoint
{
    public Task Publish<TMessage>(TMessage message, CancellationToken ct = default) where TMessage : class
        => Task.CompletedTask;
}

public static class ServiceCollectionDbExtensions
{
    public static IServiceCollection AddDbContext<TContext>(
        this IServiceCollection services,
        Action<DbContextOptionsBuilder> configure
    ) where TContext : DbContext, new()
    {
        services.AddScoped(_ => new TContext());
        return services;
    }
}
