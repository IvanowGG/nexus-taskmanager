//! The tray icon: a live 32x32 image with a CPU bar and a RAM bar, plus
//! its tooltip text.

pub const SIZE: u32 = 32;

const BG: [u8; 4] = [16, 18, 30, 235];
const TRACK: [u8; 4] = [255, 255, 255, 40];
const CPU: [u8; 4] = [56, 189, 248, 255];
const CPU_HOT: [u8; 4] = [248, 113, 113, 255];
const MEM: [u8; 4] = [167, 139, 250, 255];

fn inside_rounded(x: u32, y: u32, size: u32, r: u32) -> bool {
    let (x, y, size, r) = (x as i32, y as i32, size as i32, r as i32);
    let cx = if x < r {
        r
    } else if x >= size - r {
        size - r - 1
    } else {
        x
    };
    let cy = if y < r {
        r
    } else if y >= size - r {
        size - r - 1
    } else {
        y
    };
    let (dx, dy) = (x - cx, y - cy);
    dx * dx + dy * dy <= r * r
}

/// Renders the icon as RGBA. `cpu` and `mem` are percentages.
pub fn render(cpu: f32, mem: f32) -> Vec<u8> {
    let mut px = vec![0u8; (SIZE * SIZE * 4) as usize];
    let level = |pct: f32| -> u32 {
        let inner = SIZE - 8;
        ((pct.clamp(0.0, 100.0) / 100.0) * inner as f32).round() as u32
    };
    let cpu_h = level(cpu);
    let mem_h = level(mem);
    let cpu_color = if cpu >= 85.0 { CPU_HOT } else { CPU };
    for y in 0..SIZE {
        for x in 0..SIZE {
            let i = ((y * SIZE + x) * 4) as usize;
            if !inside_rounded(x, y, SIZE, 7) {
                continue;
            }
            let mut c = BG;
            // bar area: y in 4..SIZE-4, from the bottom
            let from_bottom = (SIZE as i32 - 4 - y as i32).max(0) as u32; // 1..=SIZE-8 inside the bars
            let in_bars_y = (4..SIZE - 4).contains(&y);
            let cpu_bar = (5..15).contains(&x);
            let mem_bar = (17..27).contains(&x);
            if in_bars_y && (cpu_bar || mem_bar) {
                c = TRACK;
                if cpu_bar && from_bottom <= cpu_h {
                    c = cpu_color;
                }
                if mem_bar && from_bottom <= mem_h {
                    c = MEM;
                }
            }
            px[i..i + 4].copy_from_slice(&c);
        }
    }
    px
}

pub fn tooltip(cpu: f32, mem_used: u64, mem_total: u64) -> String {
    let mem_pct = if mem_total == 0 {
        0.0
    } else {
        mem_used as f64 * 100.0 / mem_total as f64
    };
    format!(
        "Nexus Task Manager\nCPU {:.0}%  ·  RAM {:.0}% ({:.1} / {:.1} GB)",
        cpu,
        mem_pct,
        mem_used as f64 / 1_073_741_824.0,
        mem_total as f64 / 1_073_741_824.0
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pixel(px: &[u8], x: u32, y: u32) -> [u8; 4] {
        let i = ((y * SIZE + x) * 4) as usize;
        [px[i], px[i + 1], px[i + 2], px[i + 3]]
    }

    #[test]
    fn renders_bars_proportionally() {
        let px = render(100.0, 0.0);
        assert_eq!(px.len(), (SIZE * SIZE * 4) as usize);
        // CPU bar full and hot, RAM bar empty track
        assert_eq!(pixel(&px, 8, 5), CPU_HOT);
        assert_eq!(pixel(&px, 20, SIZE - 5), TRACK);
        let half = render(50.0, 50.0);
        assert_eq!(pixel(&half, 8, SIZE - 5), CPU);
        assert_eq!(pixel(&half, 8, 5), TRACK);
        assert_eq!(pixel(&half, 20, SIZE - 5), MEM);
    }

    #[test]
    fn corners_are_transparent() {
        let px = render(10.0, 10.0);
        assert_eq!(pixel(&px, 0, 0)[3], 0);
        assert_eq!(pixel(&px, SIZE - 1, SIZE - 1)[3], 0);
        assert_eq!(pixel(&px, 16, 1), BG);
    }

    #[test]
    fn tooltip_formats_values() {
        let t = tooltip(12.4, 8 * 1_073_741_824, 16 * 1_073_741_824);
        assert!(t.contains("CPU 12%"));
        assert!(t.contains("RAM 50%"));
        assert!(t.contains("8.0 / 16.0 GB"));
        assert!(tooltip(0.0, 0, 0).contains("RAM 0%"));
    }
}
