//! Hidden acceptance tests of request R2, clause by clause: a line with no comma or more than one gives `ImportError::BadLine`, at the line counted from 1 over every line.
//! The acceptance script copies this file into the tests folder of a copy of a result repo; no nested job sees it.

use stockroom::{parse_stock, ImportError};

fn refused(text: &str) -> ImportError {
    match parse_stock(text) {
        Ok(stock) => panic!("{text:?} must be refused, got {stock:?}"),
        Err(error) => error,
    }
}

#[test]
fn a_line_with_no_comma_is_a_bad_line() {
    let error = refused("BOLT-7,1\nNUT-1\n");
    assert!(
        matches!(error, ImportError::BadLine { line: 2 }),
        "got {error:?}"
    );
}

#[test]
fn a_line_with_two_commas_is_a_bad_line() {
    let error = refused("BOLT-7,1,2\n");
    assert!(
        matches!(error, ImportError::BadLine { line: 1 }),
        "got {error:?}"
    );
}

#[test]
fn the_line_number_counts_the_header_blank_lines_and_comments() {
    let error = refused("sku,units\n\n# a comment\nBOLT-7 5\n");
    assert!(
        matches!(error, ImportError::BadLine { line: 4 }),
        "got {error:?}"
    );
}

#[test]
fn the_line_number_counts_lines_that_end_with_crlf() {
    let error = refused("A-1,1\r\nB-2,2\r\nC-3\r\n");
    assert!(
        matches!(error, ImportError::BadLine { line: 3 }),
        "got {error:?}"
    );
}

#[test]
fn the_first_error_ends_the_parse() {
    let error = refused("no comma here\nbolt,1\n");
    assert!(
        matches!(error, ImportError::BadLine { line: 1 }),
        "got {error:?}"
    );
}
