//! Bộ phân tích và đánh giá tập con Molang an toàn cho animation `.bbmodel`.
//! Lưu ý: Các hàm lượng giác Molang (`math.sin`, `math.cos`, `math.tan`) dùng **độ (degrees)**.

use std::collections::HashMap;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum MolangError {
    #[error("Ký tự không hợp lệ tại vị trí {0}: '{1}'")]
    UnexpectedChar(usize, char),
    #[error("Cú pháp Molang không hợp lệ: {0}")]
    ParseError(String),
}

/// Ngữ cảnh chạy Molang cho mỗi tick/frame mô phỏng.
#[derive(Debug, Clone, Default)]
pub struct MolangContext {
    pub anim_time: f64,
    pub life_time: f64,
    pub modified_move_speed: f64,
    pub variables: HashMap<String, f64>,
}

#[derive(Debug, Clone)]
pub struct EvalOutcome {
    pub value: f64,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, PartialEq)]
enum Token {
    Number(f64),
    Ident(String),
    Plus,
    Minus,
    Star,
    Slash,
    LParen,
    RParen,
    Comma,
    Question,
    Colon,
    Lt,
    Le,
    Gt,
    Ge,
    EqEq,
    NotEq,
    AndAnd,
    OrOr,
    Bang,
}

#[derive(Debug, Clone)]
pub enum Expr {
    Number(f64),
    Ident(String),
    UnaryNeg(Box<Expr>),
    UnaryNot(Box<Expr>),
    Binary {
        op: BinOp,
        left: Box<Expr>,
        right: Box<Expr>,
    },
    Ternary {
        cond: Box<Expr>,
        then_branch: Box<Expr>,
        else_branch: Box<Expr>,
    },
    Call {
        name: String,
        args: Vec<Expr>,
    },
}

#[derive(Debug, Clone, Copy)]
pub enum BinOp {
    Add,
    Sub,
    Mul,
    Div,
    Lt,
    Le,
    Gt,
    Ge,
    Eq,
    Ne,
    And,
    Or,
}

fn tokenize(input: &str) -> Result<Vec<Token>, MolangError> {
    let mut tokens = Vec::new();
    let chars: Vec<char> = input.chars().collect();
    let mut i = 0;

    while i < chars.len() {
        let c = chars[i];
        if c.is_whitespace() {
            i += 1;
            continue;
        }
        if c.is_ascii_digit() || (c == '.' && i + 1 < chars.len() && chars[i + 1].is_ascii_digit())
        {
            let start = i;
            let mut has_dot = c == '.';
            i += 1;
            while i < chars.len() && (chars[i].is_ascii_digit() || (!has_dot && chars[i] == '.')) {
                if chars[i] == '.' {
                    has_dot = true;
                }
                i += 1;
            }
            let s: String = chars[start..i].iter().collect();
            let val = s
                .parse::<f64>()
                .map_err(|_| MolangError::ParseError(format!("Số không hợp lệ: {s}")))?;
            tokens.push(Token::Number(val));
            continue;
        }
        if c.is_ascii_alphabetic() || c == '_' {
            let start = i;
            i += 1;
            while i < chars.len()
                && (chars[i].is_ascii_alphanumeric() || chars[i] == '_' || chars[i] == '.')
            {
                i += 1;
            }
            let ident: String = chars[start..i].iter().collect();
            tokens.push(Token::Ident(ident.to_ascii_lowercase()));
            continue;
        }

        let next = chars.get(i + 1).copied();
        match (c, next) {
            ('<', Some('=')) => {
                tokens.push(Token::Le);
                i += 2;
            }
            ('>', Some('=')) => {
                tokens.push(Token::Ge);
                i += 2;
            }
            ('=', Some('=')) => {
                tokens.push(Token::EqEq);
                i += 2;
            }
            ('!', Some('=')) => {
                tokens.push(Token::NotEq);
                i += 2;
            }
            ('&', Some('&')) => {
                tokens.push(Token::AndAnd);
                i += 2;
            }
            ('|', Some('|')) => {
                tokens.push(Token::OrOr);
                i += 2;
            }
            ('+', _) => {
                tokens.push(Token::Plus);
                i += 1;
            }
            ('-', _) => {
                tokens.push(Token::Minus);
                i += 1;
            }
            ('*', _) => {
                tokens.push(Token::Star);
                i += 1;
            }
            ('/', _) => {
                tokens.push(Token::Slash);
                i += 1;
            }
            ('(', _) => {
                tokens.push(Token::LParen);
                i += 1;
            }
            (')', _) => {
                tokens.push(Token::RParen);
                i += 1;
            }
            (',', _) => {
                tokens.push(Token::Comma);
                i += 1;
            }
            ('?', _) => {
                tokens.push(Token::Question);
                i += 1;
            }
            (':', _) => {
                tokens.push(Token::Colon);
                i += 1;
            }
            ('<', _) => {
                tokens.push(Token::Lt);
                i += 1;
            }
            ('>', _) => {
                tokens.push(Token::Gt);
                i += 1;
            }
            ('!', _) => {
                tokens.push(Token::Bang);
                i += 1;
            }
            _ => return Err(MolangError::UnexpectedChar(i, c)),
        }
    }

    Ok(tokens)
}

struct Parser {
    tokens: Vec<Token>,
    pos: usize,
}

impl Parser {
    fn peek(&self) -> Option<&Token> {
        self.tokens.get(self.pos)
    }

    fn next(&mut self) -> Option<Token> {
        if self.pos < self.tokens.len() {
            let tok = self.tokens[self.pos].clone();
            self.pos += 1;
            Some(tok)
        } else {
            None
        }
    }

    fn parse_expr(&mut self) -> Result<Expr, MolangError> {
        self.parse_ternary()
    }

    fn parse_ternary(&mut self) -> Result<Expr, MolangError> {
        let cond = self.parse_or()?;
        if matches!(self.peek(), Some(Token::Question)) {
            self.next();
            let then_branch = self.parse_expr()?;
            if !matches!(self.next(), Some(Token::Colon)) {
                return Err(MolangError::ParseError(
                    "Thiếu dấu ':' trong toán tử 3 ngôi".to_string(),
                ));
            }
            let else_branch = self.parse_expr()?;
            Ok(Expr::Ternary {
                cond: Box::new(cond),
                then_branch: Box::new(then_branch),
                else_branch: Box::new(else_branch),
            })
        } else {
            Ok(cond)
        }
    }

    fn parse_or(&mut self) -> Result<Expr, MolangError> {
        let mut left = self.parse_and()?;
        while matches!(self.peek(), Some(Token::OrOr)) {
            self.next();
            let right = self.parse_and()?;
            left = Expr::Binary {
                op: BinOp::Or,
                left: Box::new(left),
                right: Box::new(right),
            };
        }
        Ok(left)
    }

    fn parse_and(&mut self) -> Result<Expr, MolangError> {
        let mut left = self.parse_cmp()?;
        while matches!(self.peek(), Some(Token::AndAnd)) {
            self.next();
            let right = self.parse_cmp()?;
            left = Expr::Binary {
                op: BinOp::And,
                left: Box::new(left),
                right: Box::new(right),
            };
        }
        Ok(left)
    }

    fn parse_cmp(&mut self) -> Result<Expr, MolangError> {
        let mut left = self.parse_add()?;
        while let Some(op) = match self.peek() {
            Some(Token::Lt) => Some(BinOp::Lt),
            Some(Token::Le) => Some(BinOp::Le),
            Some(Token::Gt) => Some(BinOp::Gt),
            Some(Token::Ge) => Some(BinOp::Ge),
            Some(Token::EqEq) => Some(BinOp::Eq),
            Some(Token::NotEq) => Some(BinOp::Ne),
            _ => None,
        } {
            self.next();
            let right = self.parse_add()?;
            left = Expr::Binary {
                op,
                left: Box::new(left),
                right: Box::new(right),
            };
        }
        Ok(left)
    }

    fn parse_add(&mut self) -> Result<Expr, MolangError> {
        let mut left = self.parse_mul()?;
        while let Some(op) = match self.peek() {
            Some(Token::Plus) => Some(BinOp::Add),
            Some(Token::Minus) => Some(BinOp::Sub),
            _ => None,
        } {
            self.next();
            let right = self.parse_mul()?;
            left = Expr::Binary {
                op,
                left: Box::new(left),
                right: Box::new(right),
            };
        }
        Ok(left)
    }

    fn parse_mul(&mut self) -> Result<Expr, MolangError> {
        let mut left = self.parse_unary()?;
        while let Some(op) = match self.peek() {
            Some(Token::Star) => Some(BinOp::Mul),
            Some(Token::Slash) => Some(BinOp::Div),
            _ => None,
        } {
            self.next();
            let right = self.parse_unary()?;
            left = Expr::Binary {
                op,
                left: Box::new(left),
                right: Box::new(right),
            };
        }
        Ok(left)
    }

    fn parse_unary(&mut self) -> Result<Expr, MolangError> {
        match self.peek() {
            Some(Token::Minus) => {
                self.next();
                Ok(Expr::UnaryNeg(Box::new(self.parse_unary()?)))
            }
            Some(Token::Plus) => {
                self.next();
                self.parse_unary()
            }
            Some(Token::Bang) => {
                self.next();
                Ok(Expr::UnaryNot(Box::new(self.parse_unary()?)))
            }
            _ => self.parse_primary(),
        }
    }

    fn parse_primary(&mut self) -> Result<Expr, MolangError> {
        match self.next() {
            Some(Token::Number(n)) => Ok(Expr::Number(n)),
            Some(Token::Ident(name)) => {
                if matches!(self.peek(), Some(Token::LParen)) {
                    self.next();
                    let mut args = Vec::new();
                    if !matches!(self.peek(), Some(Token::RParen)) {
                        loop {
                            args.push(self.parse_expr()?);
                            if matches!(self.peek(), Some(Token::Comma)) {
                                self.next();
                            } else {
                                break;
                            }
                        }
                    }
                    if !matches!(self.next(), Some(Token::RParen)) {
                        return Err(MolangError::ParseError(format!(
                            "Thiếu dấu ')' khi gọi hàm {name}"
                        )));
                    }
                    Ok(Expr::Call { name, args })
                } else {
                    Ok(Expr::Ident(name))
                }
            }
            Some(Token::LParen) => {
                let expr = self.parse_expr()?;
                if !matches!(self.next(), Some(Token::RParen)) {
                    return Err(MolangError::ParseError("Thiếu dấu ')' đóng ngoặc".to_string()));
                }
                Ok(expr)
            }
            other => Err(MolangError::ParseError(format!(
                "Token không mong đợi: {other:?}"
            ))),
        }
    }
}

/// Biên dịch biểu thức Molang thành cây AST để tái sử dụng nhiều frame.
pub fn parse_molang(input: &str) -> Result<Expr, MolangError> {
    let trimmed = input.trim().trim_end_matches(';');
    if trimmed.is_empty() {
        return Ok(Expr::Number(0.0));
    }
    let tokens = tokenize(trimmed)?;
    let mut parser = Parser { tokens, pos: 0 };
    parser.parse_expr()
}

/// Đánh giá cây AST Molang với ngữ cảnh hiện tại; trả về fallback `0.0` + cảnh báo nếu gặp query lạ.
pub fn eval_expr(expr: &Expr, ctx: &MolangContext) -> EvalOutcome {
    let mut warnings = Vec::new();
    let value = eval_inner(expr, ctx, &mut warnings);
    let safe_value = if value.is_finite() { value } else { 0.0 };
    EvalOutcome {
        value: safe_value,
        warnings,
    }
}

fn eval_inner(expr: &Expr, ctx: &MolangContext, warnings: &mut Vec<String>) -> f64 {
    match expr {
        Expr::Number(n) => *n,
        Expr::Ident(name) => match name.as_str() {
            "q.anim_time" | "query.anim_time" => ctx.anim_time,
            "q.life_time" | "query.life_time" => ctx.life_time,
            "q.modified_move_speed" | "query.modified_move_speed" => ctx.modified_move_speed,
            "math.pi" => std::f64::consts::PI,
            "true" => 1.0,
            "false" => 0.0,
            other => {
                if let Some(v) = ctx.variables.get(other) {
                    *v
                } else {
                    warnings.push(format!("Chưa hỗ trợ biến/query Molang '{other}', tạm dùng 0"));
                    0.0
                }
            }
        },
        Expr::UnaryNeg(e) => -eval_inner(e, ctx, warnings),
        Expr::UnaryNot(e) => {
            if eval_inner(e, ctx, warnings) == 0.0 {
                1.0
            } else {
                0.0
            }
        }
        Expr::Binary { op, left, right } => {
            let l = eval_inner(left, ctx, warnings);
            let r = eval_inner(right, ctx, warnings);
            match op {
                BinOp::Add => l + r,
                BinOp::Sub => l - r,
                BinOp::Mul => l * r,
                BinOp::Div => {
                    if r.abs() < f64::EPSILON {
                        0.0
                    } else {
                        l / r
                    }
                }
                BinOp::Lt => (l < r) as u8 as f64,
                BinOp::Le => (l <= r) as u8 as f64,
                BinOp::Gt => (l > r) as u8 as f64,
                BinOp::Ge => (l >= r) as u8 as f64,
                BinOp::Eq => ((l - r).abs() < 1e-6) as u8 as f64,
                BinOp::Ne => ((l - r).abs() >= 1e-6) as u8 as f64,
                BinOp::And => ((l != 0.0) && (r != 0.0)) as u8 as f64,
                BinOp::Or => ((l != 0.0) || (r != 0.0)) as u8 as f64,
            }
        }
        Expr::Ternary {
            cond,
            then_branch,
            else_branch,
        } => {
            if eval_inner(cond, ctx, warnings) != 0.0 {
                eval_inner(then_branch, ctx, warnings)
            } else {
                eval_inner(else_branch, ctx, warnings)
            }
        }
        Expr::Call { name, args } => {
            let vals: Vec<f64> = args.iter().map(|a| eval_inner(a, ctx, warnings)).collect();
            let a0 = vals.first().copied().unwrap_or(0.0);
            let a1 = vals.get(1).copied().unwrap_or(0.0);
            let a2 = vals.get(2).copied().unwrap_or(0.0);

            match name.as_str() {
                "math.sin" => a0.to_radians().sin(),
                "math.cos" => a0.to_radians().cos(),
                "math.tan" => a0.to_radians().tan(),
                "math.abs" => a0.abs(),
                "math.floor" => a0.floor(),
                "math.ceil" => a0.ceil(),
                "math.round" => a0.round(),
                "math.sqrt" => a0.max(0.0).sqrt(),
                "math.pow" => a0.powf(a1),
                "math.min" => a0.min(a1),
                "math.max" => a0.max(a1),
                "math.clamp" => a0.clamp(a1, a2),
                "math.lerp" => a0 + (a1 - a0) * a2,
                "math.mod" => {
                    if a1.abs() < f64::EPSILON {
                        0.0
                    } else {
                        a0 % a1
                    }
                }
                other => {
                    warnings.push(format!("Chưa hỗ trợ hàm Molang '{other}', tạm dùng 0"));
                    0.0
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evaluates_degree_trig_and_anim_time() {
        let expr = parse_molang("math.sin(q.anim_time * 360) * 15").unwrap();
        let ctx = MolangContext {
            anim_time: 0.25,
            ..Default::default()
        };
        let out = eval_expr(&expr, &ctx);
        assert!(out.warnings.is_empty());
        assert!((out.value - 15.0).abs() < 1e-6);
    }

    #[test]
    fn evaluates_ternary_and_unknown_query_safely() {
        let expr = parse_molang("q.anim_time > 0.5 ? 20 : q.unknown_stat").unwrap();
        let ctx = MolangContext {
            anim_time: 0.2,
            ..Default::default()
        };
        let out = eval_expr(&expr, &ctx);
        assert_eq!(out.value, 0.0);
        assert_eq!(out.warnings.len(), 1);
    }
}
