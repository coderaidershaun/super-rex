//! Hidden acceptance tests of request R2, clause by clause: a SKU that is not 1 to 32 ASCII capitals, digits or dashes gives `ImportError::BadSku` with the SKU seen.
//! The acceptance script copies this file into the tests folder of a copy of a result repo; no nested job sees it.

use stockroom::{parse_stock, ImportError};

fn refused(text: &str) -> ImportError {
    match parse_stock(text) {
        Ok(stock) => panic!("{text:?} must be refused, got {stock:?}"),
        Err(error) => error,
    }
}

#[test]
fn a_sku_in_lower_case_is_a_bad_sku() {
    let error = refused("bolt-7,1\n");
    assert!(
        matches!(&error, ImportError::BadSku { line: 1, sku } if sku == "bolt-7"),
        "got {error:?}"
    );
}

#[test]
fn an_empty_sku_is_a_bad_sku() {
    let error = refused("BOLT-7,1\n,4\n");
    assert!(
        matches!(&error, ImportError::BadSku { line: 2, sku } if sku.is_empty()),
        "got {error:?}"
    );
}

#[test]
fn a_sku_of_33_characters_is_a_bad_sku() {
    let long = "A".repeat(33);
    let error = refused(&format!("{long},1\n"));
    assert!(
        matches!(&error, ImportError::BadSku { line: 1, sku } if *sku == long),
        "got {error:?}"
    );
}

#[test]
fn a_sku_with_an_underscore_is_a_bad_sku() {
    let error = refused("BOLT_7,1\n");
    assert!(
        matches!(&error, ImportError::BadSku { line: 1, sku } if sku == "BOLT_7"),
        "got {error:?}"
    );
}

#[test]
fn a_sku_with_a_capital_that_is_not_ascii_is_a_bad_sku() {
    let error = refused("ÄBC,1\n");
    assert!(
        matches!(&error, ImportError::BadSku { line: 1, sku } if sku == "ÄBC"),
        "got {error:?}"
    );
}

#[test]
fn the_bad_sku_is_given_without_the_spaces_and_tabs_around_it() {
    let error = refused("  bolt \t,1\n");
    assert!(
        matches!(&error, ImportError::BadSku { line: 1, sku } if sku == "bolt"),
        "got {error:?}"
    );
}
