//! Pin observations at the future player command boundary, including quiet ticks.
use lawn_core::{Colony, Memory, Order, RULES_VERSION, Returns, View};

const LEN: usize = 18;

fn replay(orders: [Order; LEN]) -> [View; LEN] {
    // All four initial groups find the shortcut closed at the midpoint.
    let mut colony = Colony::new(Memory::Long, 3..7);
    orders.map(|order| {
        colony.step(order);
        colony.view()
    })
}

#[test]
fn divert_after_first_failed_trip() {
    assert_eq!(RULES_VERSION, 1);
    let mut orders = [Order::FollowTrail; LEN];
    orders[7] = Order::Divert;
    let observed = replay(orders);
    assert_eq!(observed, replay(orders));

    let mut expected = View::default();
    for (tick, actual) in observed.into_iter().enumerate() {
        expected.last = Returns::default();
        match tick {
            6..=9 => {
                expected.last.empty = 3;
                expected.failed += 3;
            }
            12 | 14 | 15 => {
                expected.last.shortcut = 3;
                expected.delivered += 3;
            }
            17 => {
                expected.last.detour = 3;
                expected.delivered += 3;
            }
            _ => {}
        }
        assert_eq!(actual, expected, "tick {tick}");
    }

    // Without the diversion, the same workers return four ticks earlier.
    orders[7] = Order::FollowTrail;
    let stayed = replay(orders);
    assert_eq!(observed[..13], stayed[..13]);
    assert_eq!(stayed[13].last.shortcut, 3);
    assert_eq!(stayed[13].delivered, observed[13].delivered + 3);
    assert_eq!(stayed[17].last.detour, 0);
    assert_eq!(stayed[17].delivered, observed[17].delivered);
}
