//! Numbers as they are sung: "47" is heard as "сорок семь".

const ONES: [[&str; 20]; 2] = [
    [
        "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
        "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen",
        "nineteen",
    ],
    [
        "ноль", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять",
        "десять", "одиннадцать", "двенадцать", "тринадцать", "четырнадцать", "пятнадцать",
        "шестнадцать", "семнадцать", "восемнадцать", "девятнадцать",
    ],
];
const TENS: [[&str; 8]; 2] = [
    ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"],
    [
        "двадцать", "тридцать", "сорок", "пятьдесят", "шестьдесят", "семьдесят", "восемьдесят",
        "девяносто",
    ],
];
const HUNDREDS: [&str; 9] = [
    "сто", "двести", "триста", "четыреста", "пятьсот", "шестьсот", "семьсот", "восемьсот",
    "девятьсот",
];
/// Longer ones are codes and telephone numbers, read one digit after another.
const LONGEST: usize = 6;

/// The words of a number written in digits.
pub fn read(digits: &str, russian: bool) -> Vec<&'static str> {
    let code = digits.len() > LONGEST || (digits.len() > 1 && digits.starts_with('0'));
    // The end of "10.000" and "10 000".
    if digits == "000" {
        return vec![if russian { "тысяч" } else { "thousand" }];
    }
    let mut out = Vec::new();
    match digits.parse::<usize>() {
        Ok(number) if !code => say(number, russian, &mut out),
        _ => {
            let ones = ONES[usize::from(russian)];
            out.extend(digits.chars().filter_map(|c| Some(ones[c.to_digit(10)? as usize])));
        }
    }
    out
}

fn say(number: usize, russian: bool, out: &mut Vec<&'static str>) {
    let (thousands, rest) = (number / 1000, number % 1000);
    // "Nineteen ninety nine".
    let by_halves = !russian && matches!(number, 1100..=1999 | 2010..=2099);
    if by_halves {
        below_thousand(number / 100, russian, out);
        match number % 100 {
            0 => out.push("hundred"),
            year => below_thousand(year, russian, out),
        }
        return;
    }
    if thousands > 0 {
        if !(russian && thousands == 1) {
            below_thousand(thousands, russian, out);
        }
        let teen = (11..=14).contains(&(thousands % 100));
        out.push(match thousands % 10 {
            _ if !russian => "thousand",
            1 if !teen => "тысяча",
            2..=4 if !teen => "тысячи",
            _ => "тысяч",
        });
        // A thousand is a woman in Russian: "одна тысяча", "две тысячи".
        for word in out.iter_mut() {
            *word = match *word {
                "один" => "одна",
                "два" => "две",
                other => other,
            };
        }
    }
    if rest > 0 || thousands == 0 {
        below_thousand(rest, russian, out);
    }
}

fn below_thousand(number: usize, russian: bool, out: &mut Vec<&'static str>) {
    let own = usize::from(russian);
    let (hundreds, rest) = (number / 100, number % 100);
    if hundreds > 0 {
        if russian {
            out.push(HUNDREDS[hundreds - 1]);
        } else {
            out.extend([ONES[own][hundreds], "hundred"]);
        }
    }
    match rest {
        0 if hundreds > 0 => (),
        0..=19 => out.push(ONES[own][rest]),
        _ => {
            out.push(TENS[own][rest / 10 - 2]);
            if rest % 10 > 0 {
                out.push(ONES[own][rest % 10]);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::read;

    #[test]
    fn numbers_are_read_as_they_are_sung() {
        let said = |digits, russian| read(digits, russian).join(" ");
        assert_eq!(said("47", true), "сорок семь");
        assert_eq!(said("0", true), "ноль");
        assert_eq!(said("100", true), "сто");
        assert_eq!(said("1000", true), "тысяча");
        assert_eq!(said("2007", true), "две тысячи семь");
        assert_eq!(said("12000", true), "двенадцать тысяч");
        assert_eq!(said("21000", true), "двадцать одна тысяча");
        assert_eq!(said("007", true), "ноль ноль семь");
        assert_eq!(said("000", true), "тысяч");
        assert_eq!(said("99", false), "ninety nine");
        assert_eq!(said("1999", false), "nineteen ninety nine");
        assert_eq!(said("1900", false), "nineteen hundred");
        assert_eq!(said("2005", false), "two thousand five");
        assert_eq!(said("350", false), "three hundred fifty");
        assert_eq!(said("8005553535", false).split(' ').count(), 10);
    }
}
