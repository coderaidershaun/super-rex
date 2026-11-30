//! Hidden acceptance tests of request R2, clause by clause: stock lists that `parse_stock` must read.
//! The acceptance script copies this file into the tests folder of a copy of a result repo; no nested job sees it.

use stockroom::{parse_stock, Stock};

fn parsed(text: &str) -> Stock {
    match parse_stock(text) {
        Ok(stock) => stock,
        Err(error) => panic!("{text:?} must parse, got {error:?}"),
    }
}

#[test]
fn a_plain_list_gives_the_units_of_each_sku() {
    let stock = parsed("BOLT-7,5\nNUT-1,3\n");
    assert_eq!(stock.units("BOLT-7"), 5);
    assert_eq!(stock.units("NUT-1"), 3);
    assert_eq!(stock.total(), 8);
}

#[test]
fn an_empty_text_gives_an_empty_stock() {
    let stock = parsed("");
    assert_eq!(stock.total(), 0);
    assert_eq!(stock.skus().count(), 0);
}

#[test]
fn blank_lines_and_comments_are_skipped() {
    let stock =
        parsed("\n  \t\n# the list of a supplier\n   \t# an indented comment\nBOLT-7,1\n\n");
    assert_eq!(stock.units("BOLT-7"), 1);
    assert_eq!(stock.skus().collect::<Vec<_>>(), ["BOLT-7"]);
}

#[test]
fn spaces_and_tabs_around_the_sku_and_the_units_are_ignored() {
    let stock = parsed(" \tBOLT-7 ,\t 12 \t\n");
    assert_eq!(stock.units("BOLT-7"), 12);
}

#[test]
fn lines_may_end_with_crlf() {
    let stock = parsed("BOLT-7,2\r\nNUT-1,3\r\n");
    assert_eq!(stock.units("BOLT-7"), 2);
    assert_eq!(stock.units("NUT-1"), 3);
    assert_eq!(stock.skus().collect::<Vec<_>>(), ["BOLT-7", "NUT-1"]);
}

#[test]
fn a_last_line_with_no_line_end_is_read() {
    assert_eq!(parsed("BOLT-7,1\nNUT-1,2").units("NUT-1"), 2);
}

#[test]
fn a_header_in_any_case_on_the_first_line_is_skipped() {
    assert_eq!(parsed("sku,units\nBOLT-7,2\n").units("BOLT-7"), 2);
    assert_eq!(parsed("SKU,UNITS\nBOLT-7,3\n").units("BOLT-7"), 3);
    assert_eq!(parsed("Sku,Units\nBOLT-7,4").units("BOLT-7"), 4);
}

#[test]
fn a_header_after_blank_lines_and_comments_is_skipped() {
    let stock = parsed("\n# exported on Monday\nsku,units\nBOLT-7,4\n");
    assert_eq!(stock.units("BOLT-7"), 4);
    assert_eq!(stock.skus().count(), 1);
}

#[test]
fn the_same_sku_on_several_lines_adds_up() {
    let stock = parsed("BOLT-7,2\nNUT-1,1\nBOLT-7,3\n");
    assert_eq!(stock.units("BOLT-7"), 5);
    assert_eq!(stock.units("NUT-1"), 1);
}

#[test]
fn units_from_zero_to_one_million_are_read() {
    assert_eq!(parsed("BOLT-7,0\n").units("BOLT-7"), 0);
    assert_eq!(parsed("BOLT-7,1000000\n").units("BOLT-7"), 1_000_000);
}

#[test]
fn a_sum_of_exactly_one_million_is_read() {
    let stock = parsed("BOLT-7,600000\nBOLT-7,400000\n");
    assert_eq!(stock.units("BOLT-7"), 1_000_000);
}

#[test]
fn a_sku_of_32_characters_of_capitals_digits_and_dashes_is_read() {
    let sku = "AB-0123456789-CDEFGHIJKLMNOPQRST";
    assert_eq!(sku.len(), 32);
    assert_eq!(parsed(&format!("{sku},7\n")).units(sku), 7);
}

#[test]
fn a_text_of_exactly_1048576_bytes_is_read() {
    let head = "BOLT-7,1\n";
    let padding = 1_048_576 - head.len() - "#\n".len();
    let text = format!("{head}#{}\n", "x".repeat(padding));
    assert_eq!(text.len(), 1_048_576);
    assert_eq!(parsed(&text).units("BOLT-7"), 1);
}
