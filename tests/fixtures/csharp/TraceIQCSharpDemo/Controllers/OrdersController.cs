using Microsoft.AspNetCore.Mvc;
using TraceIQCSharpDemo.DTOs;
using TraceIQCSharpDemo.Services;

namespace TraceIQCSharpDemo.Controllers;

/*
 * Commented-out decoy controller that MUST NOT be extracted:
 * [ApiController]
 * [Route("api/decoy")]
 * public class CommentedOutDecoyController : ControllerBase {
 *     [HttpDelete("never-exposed")]
 *     public IActionResult Never() => NoContent();
 * }
 */
[ApiController]
[Route("api/[controller]")]
public class OrdersController : ControllerBase
{
    private readonly IOrderService _orderService;

    public OrdersController(IOrderService orderService)
    {
        _orderService = orderService;
    }

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<OrderDto>> GetOrder(Guid id, CancellationToken ct)
    {
        // String trap should not create external API node: "https://ignored-comment-trap.local/v1"
        var literalMarker = @"public class StringLiteralFakeService {} http://not-an-endpoint.local";
        _ = literalMarker.Length;

        var order = await _orderService.GetOrderAsync(id, ct);
        if (order == null)
        {
            return NotFound();
        }
        return Ok(order);
    }

    [HttpPost]
    public async Task<ActionResult<OrderDto>> CreateOrder(
        [FromBody] CreateOrderRequest request,
        CancellationToken ct
    )
    {
        var created = await _orderService.CreateOrderAsync(request, ct);
        return CreatedAtAction(nameof(GetOrder), new { id = created.Id }, created);
    }
}
