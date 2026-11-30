//! Hidden acceptance tests of request R1, clause by clause: `TakeError` is a standard error, exported from the crate root, whose message names the SKU and both counts.
//! The acceptance script copies this file into the tests folder of a copy of a result repo; no nested job sees it.

use stockroom::Stock;

#[test]
fn take_error_is_a_std_error_whose_message_names_the_sku_and_both_counts() {
    fn is_std_error<E: std::error::Error>(_: &E) {}
    let mut stock = Stock::new();
    stock.add("BOLT-7", 2);
    let error = stock
        .take("BOLT-7", 5)
        .expect_err("5 of 2 units must be refused");
    is_std_error(&error);
    let message = error.to_string();
    assert!(
        message.contains("BOLT-7"),
        "message {message:?} names no SKU"
    );
    assert!(
        message.contains('2'),
        "message {message:?} names no held count"
    );
    assert!(
        message.contains('5'),
        "message {message:?} names no asked count"
    );
}

#[test]
fn take_error_of_the_crate_root_is_the_one_of_the_stock_module() {
    let mut stock = Stock::new();
    let error: stockroom::stock::TakeError = stock.take("BOLT-7", 1).expect_err("no units");
    let same: stockroom::TakeError = error;
    assert!(matches!(same, stockroom::TakeError::NotEnough { .. }));
}
