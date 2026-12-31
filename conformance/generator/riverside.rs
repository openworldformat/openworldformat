//! `riverside`, version 1, as a WebAssembly module: the generator of
//! spec/extensions/generator.md ("The example generator") behind the
//! contract of "A module". One file, no crates, no imports:
//!
//!   rustc --edition 2024 --target wasm32-unknown-unknown --crate-type cdylib \
//!     -C opt-level=z -C panic=abort -C strip=symbols -o riverside.wasm riverside.rs

use std::collections::BTreeMap;

// ---- the contract --------------------------------------------------------

#[unsafe(no_mangle)]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    Box::leak(vec![0u8; len].into_boxed_slice()).as_mut_ptr()
}

/// # Safety
/// `ptr` and `len` are a buffer `alloc` gave and the host filled.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn run(ptr: *const u8, len: usize) -> *const u8 {
    let input = unsafe { std::slice::from_raw_parts(ptr, len) };
    let (ok, text) = match std::str::from_utf8(input).map_err(|_| "not UTF-8".to_string()).and_then(made) {
        Ok(text) => (1u32, text),
        Err(why) => (0u32, why),
    };
    let mut out = Vec::with_capacity(8 + text.len());
    out.extend_from_slice(&ok.to_le_bytes());
    out.extend_from_slice(&(text.len() as u32).to_le_bytes());
    out.extend_from_slice(text.as_bytes());
    Box::leak(out.into_boxed_slice()).as_ptr()
}

// ---- just enough JSON ----------------------------------------------------

#[derive(Clone)]
enum J {
    N(f64),
    S(String),
    A(Vec<J>),
    O(BTreeMap<String, J>),
    Other,
}

struct Reader<'a>(&'a [u8], usize);

impl Reader<'_> {
    fn skip(&mut self) {
        while self.0.get(self.1).is_some_and(u8::is_ascii_whitespace) {
            self.1 += 1;
        }
    }
    fn eat(&mut self, c: u8) -> Result<(), String> {
        self.skip();
        if self.0.get(self.1) == Some(&c) { self.1 += 1; Ok(()) } else { Err("the inputs are not JSON".into()) }
    }
    fn at(&mut self, c: u8) -> bool {
        self.skip();
        self.0.get(self.1) == Some(&c)
    }
    fn value(&mut self, depth: usize) -> Result<J, String> {
        if depth > 32 { return Err("the inputs nest too deep".into()); }
        self.skip();
        match self.0.get(self.1) {
            Some(b'{') => {
                self.1 += 1;
                let mut map = BTreeMap::new();
                while !self.at(b'}') {
                    if !map.is_empty() { self.eat(b',')?; }
                    self.skip();
                    let key = self.string()?;
                    self.eat(b':')?;
                    let v = self.value(depth + 1)?;
                    map.insert(key, v);
                }
                self.1 += 1;
                Ok(J::O(map))
            }
            Some(b'[') => {
                self.1 += 1;
                let mut list = Vec::new();
                while !self.at(b']') {
                    if !list.is_empty() { self.eat(b',')?; }
                    list.push(self.value(depth + 1)?);
                }
                self.1 += 1;
                Ok(J::A(list))
            }
            Some(b'"') => Ok(J::S(self.string()?)),
            _ => {
                let start = self.1;
                while self.0.get(self.1).is_some_and(|c| !b",]} \n\t\r".contains(c)) { self.1 += 1; }
                let word = std::str::from_utf8(&self.0[start..self.1]).unwrap_or("");
                match word {
                    "true" | "false" | "null" => Ok(J::Other),
                    _ => word.parse().map(J::N).map_err(|_| "the inputs are not JSON".into()),
                }
            }
        }
    }
    fn string(&mut self) -> Result<String, String> {
        self.eat(b'"')?;
        let mut out = Vec::new();
        loop {
            let c = *self.0.get(self.1).ok_or("the inputs are not JSON")?;
            self.1 += 1;
            match c {
                b'"' => return String::from_utf8(out).map_err(|_| "not UTF-8".into()),
                b'\\' => {
                    let e = *self.0.get(self.1).ok_or("the inputs are not JSON")?;
                    self.1 += 1;
                    match e {
                        b'n' => out.push(b'\n'),
                        b't' => out.push(b'\t'),
                        b'r' => out.push(b'\r'),
                        b'b' => out.push(8),
                        b'f' => out.push(12),
                        // Nothing this generator reads is outside ASCII, so an
                        // escaped code point can only be a refusal further on.
                        b'u' => { self.1 += 4; out.push(b'?') }
                        other => out.push(other),
                    }
                }
                _ => out.push(c),
            }
        }
    }
}

/// The format's canonical text (spec/package.md, "Canonical text").
fn pretty(v: &J, depth: usize, out: &mut String) {
    let pad = "  ".repeat(depth + 1);
    match v {
        J::N(n) => out.push_str(&n.to_string()),
        J::S(s) => { out.push('"'); out.push_str(s); out.push('"') }
        J::Other => out.push_str("null"),
        J::A(list) if list.iter().all(|x| !matches!(x, J::A(_) | J::O(_))) => {
            out.push('[');
            for (i, x) in list.iter().enumerate() {
                if i > 0 { out.push_str(", "); }
                pretty(x, 0, out);
            }
            out.push(']');
        }
        J::A(list) => {
            out.push_str("[\n");
            for (i, x) in list.iter().enumerate() {
                if i > 0 { out.push_str(",\n"); }
                out.push_str(&pad);
                pretty(x, depth + 1, out);
            }
            out.push_str(&format!("\n{}]", &pad[2..]));
        }
        J::O(map) => {
            out.push_str("{\n");
            for (i, (k, x)) in map.iter().enumerate() {
                if i > 0 { out.push_str(",\n"); }
                out.push_str(&format!("{pad}\"{k}\": "));
                pretty(x, depth + 1, out);
            }
            out.push_str(&format!("\n{}}}", &pad[2..]));
        }
    }
}

fn obj<const N: usize>(members: [(&str, J); N]) -> J {
    J::O(members.into_iter().map(|(k, v)| (k.to_string(), v)).collect())
}
fn nums(list: &[f64]) -> J {
    J::A(list.iter().map(|n| J::N(*n)).collect())
}
fn text(s: &str) -> J {
    J::S(s.to_string())
}

// ---- the generator -------------------------------------------------------

struct Pcg { state: u64, inc: u64 }

impl Pcg {
    const MUL: u64 = 6364136223846793005;
    fn new(seed: u64, name: &str) -> Self {
        let hash = name.bytes().fold(2166136261u32, |h, b| (h ^ b as u32).wrapping_mul(16777619));
        let inc = 2 * hash as u64 + 1;
        Pcg { state: inc.wrapping_add(seed).wrapping_mul(Self::MUL).wrapping_add(inc), inc }
    }
    fn draw(&mut self, lo: i64, hi: i64) -> i64 {
        let old = self.state;
        self.state = old.wrapping_mul(Self::MUL).wrapping_add(self.inc);
        let x = (((old >> 18) ^ old) >> 27) as u32;
        lo + ((x.rotate_right((old >> 59) as u32) as u64 * (hi - lo + 1) as u64) >> 32) as i64
    }
}

fn whole(v: Option<&J>, lo: f64, hi: f64) -> Option<f64> {
    match v { Some(J::N(n)) if n.fract() == 0.0 && *n >= lo && *n <= hi => Some(*n), _ => None }
}

fn number(word: &str) -> Option<i64> {
    let digits = word.strip_prefix('-').unwrap_or(word);
    let plain = !digits.is_empty() && digits.len() <= 9 && digits.bytes().all(|b| b.is_ascii_digit());
    let leading = digits.starts_with('0') && word != "0";
    if plain && !leading { word.parse().ok() } else { None }
}

const LINES: [(&str, &[(i64, i64)]); 3] = [
    ("river", &[(-5000, 5000), (100, 2000)]),
    ("bridge", &[(-3000, 3000)]),
    ("houses", &[(1, 64), (-5000, 5000), (500, 3000)]),
];

fn made(input: &str) -> Result<String, String> {
    let mut reader = Reader(input.as_bytes(), 0);
    let J::O(inputs) = reader.value(0)? else { return Err("the inputs are an object".into()) };
    let seed = whole(inputs.get("seed"), 0.0, 9007199254740991.0).ok_or("seed is a whole number, 0 to 2^53-1")? as u64;
    let wind = match inputs.get("params") {
        None => 3.0,
        Some(J::O(params)) => {
            if params.keys().any(|k| k != "wind") { return Err("params: not a setting of riverside".into()); }
            match params.get("wind") {
                None => 3.0,
                wind => whole(wind, 0.0, 10.0).ok_or("params/wind is a whole number, 0 to 10")?,
            }
        }
        Some(_) => return Err("params is an object".into()),
    };
    let Some(J::S(program)) = inputs.get("program") else { return Err("riverside needs a program".into()) };

    let mut plan: [Option<Vec<i64>>; 3] = [None, None, None];
    for (n, line) in program.split('\n').enumerate().filter(|(_, l)| !l.is_empty()) {
        let bad = |why: &str| format!("line {}: {why}", n + 1);
        let mut words = line.split(' ');
        let word = words.next().unwrap_or("");
        let k = LINES.iter().position(|(name, _)| *name == word).ok_or(bad("not a river, a bridge or houses"))?;
        let numbers: Vec<i64> = words.map(number).collect::<Option<_>>().ok_or(bad("not a whole number"))?;
        let ranges = LINES[k].1;
        if numbers.len() != ranges.len() || numbers.iter().zip(ranges).any(|(v, (lo, hi))| v < lo || v > hi) {
            return Err(bad("a number is missing or out of range"));
        }
        if plan[k].replace(numbers).is_some() { return Err(bad("a second one")); }
    }
    let [river, bridge, houses] = plan;
    if bridge.is_some() && river.is_none() { return Err("a bridge needs a river".into()); }

    let mut entities: Vec<J> = Vec::new();
    let mut add = |entity: J| {
        let id = entities.len() as f64 + 1.0;
        if let J::O(mut map) = entity { map.insert("id".into(), J::N(id)); entities.push(J::O(map)); }
        id
    };
    let at = |x: f64, y: f64, z: f64| obj([("position", nums(&[x, y, z]))]);
    let cuboid = |x: f64, y: f64, z: f64| obj([("Cuboid", obj([("x", J::N(x)), ("y", J::N(y)), ("z", J::N(z))]))]);
    let color = |c: [f64; 4]| obj([("color", nums(&c))]);

    add(obj([("name", text("air")), ("audio", obj([
        ("kind", text("ambient")), ("volume", J::N(0.4)),
        ("source", obj([("Wind", obj([("speed", J::N(wind / 10.0)), ("gustiness", J::N(0.5))]))])),
    ]))]));
    if let Some(r) = &river {
        let (z, width) = (r[0] as f64, r[1] as f64);
        let id = add(obj([
            ("name", text("river")), ("transform", at(0.0, 0.05, z / 100.0)), ("shape", cuboid(60.0, 0.1, width / 100.0)),
            ("material", obj([("color", nums(&[0.2, 0.42, 0.5, 1.0])), ("roughness", J::N(0.2))])),
        ]));
        add(obj([("name", text("river/water")), ("parent", J::N(id)), ("audio", obj([
            ("kind", text("sfx")), ("volume", J::N(0.7)), ("radius", J::N((width + 1000.0) / 100.0)),
            ("source", obj([("Stream", obj([("flow_rate", J::N(0.6))]))])),
        ]))]));
        if let Some(b) = &bridge {
            add(obj([
                ("name", text("bridge")), ("transform", at(b[0] as f64 / 100.0, 0.4, z / 100.0)),
                ("shape", cuboid(3.0, 0.3, (width + 200.0) / 100.0)), ("material", color([0.5, 0.42, 0.33, 1.0])),
            ]));
        }
    }
    if let Some(h) = &houses {
        let (count, z, step) = (h[0], h[1], h[2]);
        let first = -((count - 1) * step / 2);
        let placed: Vec<(i64, i64, i64)> = (1..=count).map(|i| {
            let mut p = Pcg::new(seed, &format!("house-{i}"));
            let height = p.draw(250, 450);
            let x = first + (i - 1) * step + p.draw(-50, 50);
            (height, x, z + p.draw(-50, 50))
        }).collect();
        let inn = bridge.as_ref().and_then(|b| (0..placed.len()).min_by_key(|&i| ((placed[i].1 - b[0]).abs(), i)));
        for (i, &(height, x, z)) in placed.iter().enumerate() {
            let name = if inn == Some(i) { "inn".to_string() } else { format!("house-{}", i + 1) };
            let id = add(obj([
                ("name", text(&name)), ("transform", at(x as f64 / 100.0, height as f64 / 200.0, z as f64 / 100.0)),
                ("shape", cuboid(4.0, height as f64 / 100.0, 4.0)), ("material", color([0.8, 0.76, 0.68, 1.0])),
            ]));
            add(obj([
                ("name", text(&format!("{name}/door"))), ("parent", J::N(id)),
                ("transform", at(0.0, (200 - height) as f64 / 200.0, 2.05)),
                ("shape", cuboid(0.9, 2.0, 0.1)), ("material", color([0.35, 0.22, 0.14, 1.0])),
            ]));
            if inn == Some(i) {
                add(obj([("name", text("inn/hearth")), ("parent", J::N(id)), ("audio", obj([
                    ("kind", text("sfx")), ("volume", J::N(0.5)), ("radius", J::N(8.0)),
                    ("source", obj([("Fire", obj([("intensity", J::N(0.5)), ("crackle", J::N(0.6))]))])),
                ]))]));
            }
        }
    }
    let world = obj([("version", J::N(3.0)), ("meta", obj([("name", text("riverside"))])), ("entities", J::A(entities))]);
    let mut out = String::new();
    pretty(&world, 0, &mut out);
    out.push('\n');
    Ok(out)
}
