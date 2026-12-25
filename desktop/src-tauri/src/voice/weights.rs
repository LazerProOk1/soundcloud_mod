//! Moves the weights of a model out of its file into one of their own. The runtime maps such a file
//! instead of copying it, and hearing a song then takes half the memory.
//!
//! A model is a protobuf message: only the few fields on the way to the weights are looked into,
//! everything else is copied as it is.

use std::io::{self, Write};

/// Model.graph, Graph.initializer.
const GRAPH: u64 = 7;
const INITIALIZER: u64 = 5;
/// Tensor.raw_data, Tensor.external_data, Tensor.data_location and the value "external" of it.
const RAW_DATA: u64 = 9;
const EXTERNAL_DATA: u64 = 13;
const DATA_LOCATION: u64 = 14;
const EXTERNAL: u64 = 1;
/// Smaller ones stay inside: the runtime reads them while it loads the model.
const LEAST: usize = 1024;
/// Numbers of any kind and the instructions that read them are content with this.
const ALIGN: u64 = 64;

struct Field<'a> {
    number: u64,
    /// The field as it stands in the file.
    whole: &'a [u8],
    /// The content of a string or a message; empty for a number.
    inside: &'a [u8],
}

fn broken() -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, "the model cannot be read")
}

fn varint(from: &[u8], at: &mut usize) -> io::Result<u64> {
    let mut value = 0;
    for shift in (0..64).step_by(7) {
        let byte = *from.get(*at).ok_or_else(broken)?;
        *at += 1;
        value |= u64::from(byte & 0x7f) << shift;
        if byte < 0x80 {
            return Ok(value);
        }
    }
    Err(broken())
}

fn fields(message: &[u8]) -> impl Iterator<Item = io::Result<Field<'_>>> {
    let mut at = 0;
    std::iter::from_fn(move || {
        if at >= message.len() {
            return None;
        }
        let mut read = || {
            let start = at;
            let key = varint(message, &mut at)?;
            let size = match key & 7 {
                0 => {
                    varint(message, &mut at)?;
                    0
                }
                1 => 8,
                2 => varint(message, &mut at)? as usize,
                5 => 4,
                _ => return Err(broken()),
            };
            let end = at.checked_add(size).filter(|&end| end <= message.len()).ok_or_else(broken)?;
            let inside = if key & 7 == 2 { &message[at..end] } else { &[] };
            at = end;
            Ok(Field { number: key >> 3, whole: &message[start..end], inside })
        };
        let field = read();
        if field.is_err() {
            at = message.len();
        }
        Some(field)
    })
}

fn put_varint(to: &mut Vec<u8>, mut value: u64) {
    while value >= 0x80 {
        to.push(value as u8 | 0x80);
        value >>= 7;
    }
    to.push(value as u8);
}

fn put(to: &mut Vec<u8>, number: u64, inside: &[u8]) {
    put_varint(to, number << 3 | 2);
    put_varint(to, inside.len() as u64);
    to.extend_from_slice(inside);
}

/// Writes the weights to `weights`, which stands next to the model under `name`, and returns the
/// model without them.
pub fn take_out(model: &[u8], weights: &mut impl Write, name: &str) -> io::Result<Vec<u8>> {
    let mut written = 0u64;
    let mut out = Vec::new();
    for field in fields(model) {
        let field = field?;
        if field.number != GRAPH {
            out.extend_from_slice(field.whole);
            continue;
        }
        let mut graph = Vec::new();
        for part in fields(field.inside) {
            let part = part?;
            let tensor = fields(part.inside).collect::<io::Result<Vec<_>>>();
            let data = match &tensor {
                Ok(tensor) if part.number == INITIALIZER => {
                    tensor.iter().find(|f| f.number == RAW_DATA && f.inside.len() >= LEAST)
                }
                _ => None,
            };
            let (Some(data), Ok(tensor)) = (data, &tensor) else {
                graph.extend_from_slice(part.whole);
                continue;
            };
            let gap = written.next_multiple_of(ALIGN) - written;
            weights.write_all(&[0; ALIGN as usize][..gap as usize])?;
            weights.write_all(data.inside)?;
            let (offset, length) = (written + gap, data.inside.len() as u64);
            written = offset + length;
            let mut moved = Vec::new();
            for field in tensor.iter().filter(|f| f.number != RAW_DATA) {
                moved.extend_from_slice(field.whole);
            }
            for (key, value) in [
                ("location", name.to_string()),
                ("offset", offset.to_string()),
                ("length", length.to_string()),
            ] {
                let mut entry = Vec::new();
                put(&mut entry, 1, key.as_bytes());
                put(&mut entry, 2, value.as_bytes());
                put(&mut moved, EXTERNAL_DATA, &entry);
            }
            put_varint(&mut moved, DATA_LOCATION << 3);
            put_varint(&mut moved, EXTERNAL);
            put(&mut graph, INITIALIZER, &moved);
        }
        put(&mut out, GRAPH, &graph);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn message(parts: &[(u64, &[u8])]) -> Vec<u8> {
        let mut out = Vec::new();
        for (number, inside) in parts {
            put(&mut out, *number, inside);
        }
        out
    }

    #[test]
    fn only_large_weights_move_out() {
        let large: Vec<u8> = (0..3000u32).map(|i| i as u8).collect();
        let first = message(&[(8, b"first"), (RAW_DATA, &large)]);
        let small = message(&[(8, b"small"), (RAW_DATA, &[7; 10])]);
        let second = message(&[(8, b"second"), (RAW_DATA, &[9; 2000])]);
        let graph = message(&[
            (1, b"a node"),
            (INITIALIZER, &first),
            (INITIALIZER, &small),
            (INITIALIZER, &second),
        ]);
        let mut model = vec![8, 9]; // a number before the graph
        model.extend(message(&[(GRAPH, &graph), (8, b"after")]));

        let mut weights = Vec::new();
        let out = take_out(&model, &mut weights, "w").unwrap();
        // The second one starts at a round place.
        assert_eq!(weights.len(), 3008 + 2000);
        assert_eq!(weights[..3000], large[..]);
        assert!(weights[3008..].iter().all(|&b| b == 9));

        assert_eq!(out[..2], [8, 9]);
        let parts: Vec<_> = fields(&out).map(Result::unwrap).collect();
        assert_eq!(parts[2].inside, b"after");
        let inside: Vec<_> = fields(parts[1].inside).map(Result::unwrap).collect();
        assert_eq!((inside[0].inside, inside[2].inside), (&b"a node"[..], &small[..]));
        let moved: Vec<_> = fields(inside[3].inside).map(Result::unwrap).collect();
        assert_eq!(moved.iter().map(|f| f.number).collect::<Vec<_>>(), [8, 13, 13, 13, 14]);
        assert_eq!(moved[2].inside, message(&[(1, b"offset"), (2, b"3008")]));
    }

    #[test]
    fn a_broken_file_is_an_error() {
        assert!(take_out(&[0x3a, 0xff, 0x01, 1], &mut Vec::new(), "w").is_err());
    }
}
