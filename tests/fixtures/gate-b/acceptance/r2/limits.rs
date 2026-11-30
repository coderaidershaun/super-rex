//! Hidden acceptance tests of request R2, clause by clause: the sum of one SKU past 1000000 gives `ImportError::TooManyUnits`, and a text past 1048576 bytes gives `ImportError::TooLarge` before any line is read.
//! The acceptance script copies this file into the tests folder of a copy of a result repo; no nested job sees it.

use stockroom::{parse_stock, ImportError};

fn refused(text: &str) -> ImportError {
    match parse_stock(text) {
        Ok(stock) => panic!(
            "a text of {} bytes must be refused, got {stock:?}",
            text.len()
        ),
        Err(error) => error,
    }
}

#[test]
fn a_sum_past_one_million_is_too_many_units_at_the_line_that_passes_it() {
    let error = refused("BOLT-7,600000\nNUT-1,5\n\nBOLT-7,400001\n");
    assert!(
        matches!(&error, ImportError::TooManyUnits { line: 4, sku } if sku == "BOLT-7"),
        "got {error:?}"
    );
}

#[test]
fn too_many_units_ends_the_parse_before_a_later_bad_line() {
    let error = refused("A-1,1000000\nA-1,1\nno comma here\n");
    assert!(
        matches!(&error, ImportError::TooManyUnits { line: 2, sku } if sku == "A-1"),
        "got {error:?}"
    );
}

#[test]
fn a_text_of_1048577_bytes_is_too_large() {
    let head = "BOLT-7,1\n";
    let padding = 1_048_577 - head.len() - "#\n".len();
    let text = format!("{head}#{}\n", "x".repeat(padding));
    assert_eq!(text.len(), 1_048_577);
    let error = refused(&text);
    assert!(
        matches!(error, ImportError::TooLarge { bytes: 1_048_577 }),
        "got {error:?}"
    );
}

#[test]
fn a_text_too_large_is_refused_before_its_bad_first_line_is_read() {
    let head = "no comma here\n";
    let padding = 2_000_000 - head.len() - "#\n".len();
    let text = format!("{head}#{}\n", "x".repeat(padding));
    let error = refused(&text);
    assert!(
        matches!(error, ImportError::TooLarge { bytes: 2_000_000 }),
        "got {error:?}"
    );
}
