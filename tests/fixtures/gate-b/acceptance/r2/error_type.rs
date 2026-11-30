//! Hidden acceptance tests of request R2, clause by clause: `ImportError` is a standard error, exported from the crate root, whose message names the line number.
//! The acceptance script copies this file into the tests folder of a copy of a result repo; no nested job sees it.

#[test]
fn import_error_is_a_std_error_whose_message_names_the_line_number() {
    fn is_std_error<E: std::error::Error>(_: &E) {}
    let text = "# a\n# b\n# c\n# d\n# e\n# f\nbolt,1\n";
    let error: stockroom::ImportError = match stockroom::parse_stock(text) {
        Ok(stock) => panic!("a lower-case SKU must be refused, got {stock:?}"),
        Err(error) => error,
    };
    is_std_error(&error);
    let message = error.to_string();
    assert!(
        message.contains('7'),
        "message {message:?} names no line number"
    );
}
