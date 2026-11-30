// Hidden acceptance script of request R1 (Stock::take and TakeError): runs the Rust tests of acceptance/r1 on a copy of a result and prints pass and fail counts.
// Usage: node tests/fixtures/gate-b/acceptance/r1.ts start | dir <folder> | git <repo> <ref> | diff <patch file> [--out <json file>]
import { acceptMain } from './hidden.ts'

acceptMain('R1', process.argv.slice(2))
