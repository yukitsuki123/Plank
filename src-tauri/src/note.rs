//! Markdown note = optional YAML frontmatter + body. Unknown keys survive a round trip.
use serde::Serialize;
use serde_json::{Map, Value};

pub struct Note {
    pub meta: Map<String, Value>,
    pub body: String,
}

pub fn parse(text: &str) -> Note {
    let t = text.strip_prefix('\u{feff}').unwrap_or(text);
    let rest = t.strip_prefix("---\n").or_else(|| t.strip_prefix("---\r\n"));
    if let Some(rest) = rest {
        let mut idx = 0;
        for line in rest.split_inclusive('\n') {
            if line.trim_end() == "---" {
                let yaml = &rest[..idx];
                let body = &rest[idx + line.len()..];
                let meta = match serde_yaml::from_str::<Value>(yaml) {
                    Ok(Value::Object(m)) => Some(m),
                    Ok(Value::Null) => Some(Map::new()),
                    _ => None,
                };
                if let Some(meta) = meta {
                    let body = body.trim_start_matches(['\r', '\n']).to_string();
                    return Note { meta, body };
                }
                break; // bad yaml: keep whole text as body, lose nothing
            }
            idx += line.len();
        }
    }
    Note { meta: Map::new(), body: t.to_string() }
}

pub fn serialize(meta: &Map<String, Value>, body: &str) -> String {
    let mut body = body.to_string();
    if !body.is_empty() && !body.ends_with('\n') {
        body.push('\n');
    }
    if meta.is_empty() {
        return body;
    }
    let yaml = serde_yaml::to_string(&Value::Object(meta.clone())).unwrap_or_default();
    format!("---\n{}---\n\n{}", yaml, body)
}

#[derive(Serialize, Clone, Default, Debug, PartialEq)]
pub struct Progress {
    pub done: u32,
    pub total: u32,
    /// One entry per leaf todo item, in document order. true = checked.
    pub segments: Vec<bool>,
}

fn indent_width(line: &str) -> usize {
    line.chars()
        .take_while(|c| *c == ' ' || *c == '\t')
        .map(|c| if c == '\t' { 4 } else { 1 })
        .sum()
}

/// Count leaf checklist items. A parent item is not counted, only its children.
pub fn progress(body: &str) -> Progress {
    let mut items: Vec<(usize, bool)> = Vec::new();
    let mut fence = false;
    for line in body.lines() {
        let tl = line.trim_start();
        if tl.starts_with("```") || tl.starts_with("~~~") {
            fence = !fence;
            continue;
        }
        if fence {
            continue;
        }
        let Some(rest) = tl
            .strip_prefix("- ")
            .or_else(|| tl.strip_prefix("* "))
            .or_else(|| tl.strip_prefix("+ "))
        else {
            continue;
        };
        let done = if rest.starts_with("[ ]") {
            false
        } else if rest.starts_with("[x]") || rest.starts_with("[X]") {
            true
        } else {
            continue;
        };
        let after = &rest[3..];
        if !(after.is_empty() || after.starts_with(' ')) {
            continue;
        }
        items.push((indent_width(line), done));
    }
    let mut segments = Vec::new();
    for i in 0..items.len() {
        let is_leaf = i + 1 == items.len() || items[i + 1].0 <= items[i].0;
        if is_leaf {
            segments.push(items[i].1);
        }
    }
    let done = segments.iter().filter(|d| **d).count() as u32;
    Progress { done, total: segments.len() as u32, segments }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frontmatter_round_trip_keeps_unknown_keys() {
        let src = "---\nstage: Doing\nvalue: 12\ncustom: [a, b]\n---\n\nHello\n";
        let n = parse(src);
        assert_eq!(n.meta["stage"], "Doing");
        assert_eq!(n.body, "Hello\n");
        let out = serialize(&n.meta, &n.body);
        let n2 = parse(&out);
        assert_eq!(n2.meta["custom"][1], "b");
        assert_eq!(n2.body, "Hello\n");
    }

    #[test]
    fn no_frontmatter_is_all_body() {
        let n = parse("# Title\n\ntext");
        assert!(n.meta.is_empty());
        assert_eq!(n.body, "# Title\n\ntext");
    }

    #[test]
    fn bad_yaml_is_kept_as_body() {
        let src = "---\n: : :\n  - [\n---\nbody";
        assert_eq!(parse(src).body, src);
    }

    #[test]
    fn progress_counts_leaves_only() {
        let body = "- [x] a\n- [ ] parent\n  - [x] kid1\n  - [ ] kid2\n- [ ] last\n```\n- [ ] ignored\n```\n- not a task\n";
        let p = progress(body);
        assert_eq!(p.total, 4);
        assert_eq!(p.done, 2);
        assert_eq!(p.segments, vec![true, true, false, false]);
    }
}
