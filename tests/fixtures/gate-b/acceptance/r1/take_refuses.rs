//! Hidden acceptance tests of request R1, clause by clause: a `take` of more units than the shelf holds gives `TakeError::NotEnough` and keeps the stock.
//! The acceptance script copies this file into the tests folder of a copy of a result repo; no nested job sees it.

use stockroom::{Stock, TakeError};

fn stock_of(items: &[(&str, u32)]) -> Stock {
    let mut stock = Stock::new();
    for &(sku, units) in items {
        stock.add(sku, units);
    }
    stock
}

#[test]
fn take_of_more_units_than_held_is_not_enough_and_keeps_the_stock() {
    let mut stock = stock_of(&[("BOLT-7", 2)]);
    let before = stock.clone();
    let error = stock
        .take("BOLT-7", 5)
        .expect_err("5 of 2 units must be refused");
    assert!(
        matches!(&error, TakeError::NotEnough { sku, have: 2, want: 5 } if sku == "BOLT-7"),
        "got {error:?}"
    );
    assert_eq!(stock, before);
}

#[test]
fn take_of_a_sku_never_added_is_not_enough_with_none_held() {
    let mut stock = stock_of(&[("NUT-1", 3)]);
    let error = stock
        .take("BOLT-7", 1)
        .expect_err("a SKU with no units must be refused");
    assert!(
        matches!(&error, TakeError::NotEnough { sku, have: 0, want: 1 } if sku == "BOLT-7"),
        "got {error:?}"
    );
    assert_eq!(stock.skus().collect::<Vec<_>>(), ["NUT-1"]);
}

#[test]
fn take_from_a_shelf_emptied_by_an_earlier_take_is_not_enough() {
    let mut stock = stock_of(&[("BOLT-7", 2)]);
    assert!(stock.take("BOLT-7", 2).is_ok());
    let error = stock
        .take("BOLT-7", 1)
        .expect_err("an empty shelf has no unit");
    assert!(
        matches!(
            &error,
            TakeError::NotEnough {
                have: 0,
                want: 1,
                ..
            }
        ),
        "got {error:?}"
    );
}
