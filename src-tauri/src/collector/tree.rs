//! Parent/child relationships between processes.

use std::collections::{HashMap, HashSet};

/// Returns `root` and all its descendants, deepest first, so that killing in
/// order never leaves an orphan that a parent could respawn.
///
/// `pairs` are `(pid, parent_pid)`. `start_times` (pid -> start time) guards
/// against PID reuse: a "child" that started before its parent is not really
/// its child (Windows recycles PIDs and never clears the parent field).
pub fn descendants(
    root: u32,
    pairs: &[(u32, Option<u32>)],
    start_times: &HashMap<u32, u64>,
) -> Vec<u32> {
    let mut children: HashMap<u32, Vec<u32>> = HashMap::new();
    for &(pid, ppid) in pairs {
        if let Some(ppid) = ppid {
            if ppid == pid {
                continue;
            }
            let older_than_parent = match (start_times.get(&pid), start_times.get(&ppid)) {
                (Some(c), Some(p)) => c < p,
                _ => false,
            };
            if !older_than_parent {
                children.entry(ppid).or_default().push(pid);
            }
        }
    }
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    fn visit(
        pid: u32,
        children: &HashMap<u32, Vec<u32>>,
        seen: &mut HashSet<u32>,
        out: &mut Vec<u32>,
    ) {
        if !seen.insert(pid) {
            return;
        }
        if let Some(kids) = children.get(&pid) {
            for &k in kids {
                visit(k, children, seen, out);
            }
        }
        out.push(pid);
    }
    visit(root, &children, &mut seen, &mut out);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn collects_children_deepest_first() {
        let pairs = [
            (1, None),
            (2, Some(1)),
            (3, Some(2)),
            (4, Some(1)),
            (5, Some(9)),
        ];
        let order = descendants(1, &pairs, &HashMap::new());
        assert_eq!(order.len(), 4);
        assert_eq!(*order.last().unwrap(), 1);
        let pos = |p| order.iter().position(|&x| x == p).unwrap();
        assert!(pos(3) < pos(2));
        assert!(!order.contains(&5));
    }

    #[test]
    fn ignores_reused_pids_and_cycles() {
        // 3 claims parent 2 but started before it: PID reuse, not a child.
        let pairs = [(2, Some(1)), (3, Some(2)), (1, Some(2))];
        let starts = HashMap::from([(1, 10), (2, 20), (3, 5)]);
        let order = descendants(2, &pairs, &starts);
        assert!(!order.contains(&3));
        // the 1 <-> 2 cycle terminates
        assert!(order.contains(&2));
    }

    #[test]
    fn leaf_is_just_itself() {
        assert_eq!(descendants(7, &[(7, Some(1))], &HashMap::new()), vec![7]);
    }
}
