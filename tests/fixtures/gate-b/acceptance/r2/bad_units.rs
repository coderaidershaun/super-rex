//! Hidden acceptance tests of request R2, clause by clause: units that are not a whole number from 0 to 1000000 in ASCII digits give `ImportError::BadUnits` with the units seen.
//! The acceptance script copies this file into the tests folder of a copy of a result repo; no nested job sees it.

use stockroom::{parse_stock, ImportError};

fn refused(text: &str) -> ImportError {
    match parse_stock(text) {
        Ok(stock) => panic!("{text:?} must be refused, got {stock:?}"),
        Err(error) => error,
    }
}

fn is_bad_units(text: &str, line: usize, units: &str) {
    let error = refused(text);
    assert!(
        matches!(&error, ImportError::BadUnits { line: seen_line, units: seen } if *seen_line == line && seen == units),
        "{text:?} must give BadUnits at line {line} with units {units:?}, got {error:?}"
    );
}

#[test]
fn units_that_are_not_a_number_are_bad_units() {
    is_bad_units("BOLT-7,many\n", 1, "many");
}

#[test]
fn empty_units_are_bad_units() {
    is_bad_units("BOLT-7,1\nNUT-1,\n", 2, "");
}

#[test]
fn units_with_a_sign_are_bad_units() {
    is_bad_units("BOLT-7,+5\n", 1, "+5");
    is_bad_units("BOLT-7,-5\n", 1, "-5");
}

#[test]
fn units_above_one_million_are_bad_units() {
    is_bad_units("BOLT-7,1000001\n", 1, "1000001");
}

#[test]
fn units_too_large_for_any_integer_type_are_bad_units() {
    is_bad_units(
        "BOLT-7,340282366920938463463374607431768211456\n",
        1,
        "340282366920938463463374607431768211456",
    );
}

#[test]
fn units_with_a_space_inside_are_bad_units() {
    is_bad_units("BOLT-7,1 000\n", 1, "1 000");
}

#[test]
fn units_with_a_decimal_point_are_bad_units() {
    is_bad_units("BOLT-7,1.5\n", 1, "1.5");
}

#[test]
fn units_in_digits_that_are_not_ascii_are_bad_units() {
    is_bad_units("BOLT-7,\u{0663}\n", 1, "\u{0663}");
}

#[test]
fn a_header_after_the_first_read_line_is_an_item_with_bad_units() {
    is_bad_units("sku,units\nSKU,UNITS\n", 2, "UNITS");
}
