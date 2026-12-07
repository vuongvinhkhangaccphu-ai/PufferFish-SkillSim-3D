/**
 * Bộ đánh giá Molang chuẩn Blockbench / Bedrock (hỗ trợ đa câu lệnh `;`, biến cục bộ `t.*`/`v.*`,
 * hàm lượng giác theo ĐỘ, `math.hermite_blend`, `math.atan2`, `return`).
 */

export interface MolangRuntimeContext {
  animTime: number;
  lifeTime: number;
  moveSpeed: number;
  vars?: Record<string, number>;
}

type Token =
  | { kind: "num"; value: number }
  | { kind: "id"; value: string }
  | { kind: "op"; value: string };

type AstNode =
  | { type: "num"; value: number }
  | { type: "id"; name: string }
  | { type: "neg"; expr: AstNode }
  | { type: "not"; expr: AstNode }
  | { type: "assign"; name: string; expr: AstNode }
  | { type: "bin"; op: string; left: AstNode; right: AstNode }
  | { type: "ternary"; cond: AstNode; thenExpr: AstNode; elseExpr: AstNode }
  | { type: "call"; name: string; args: AstNode[] };

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const compiledCache = new Map<string, AstNode[]>();

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const c = input[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9]/.test(c) || (c === "." && i + 1 < input.length && /[0-9]/.test(input[i + 1]))) {
      let s = "";
      let dot = false;
      while (i < input.length && (/[0-9]/.test(input[i]) || (!dot && input[i] === "."))) {
        if (input[i] === ".") dot = true;
        s += input[i++];
      }
      tokens.push({ kind: "num", value: parseFloat(s) || 0 });
      continue;
    }
    if (/[a-zA-Z_]/.test(c)) {
      let s = "";
      while (i < input.length && /[a-zA-Z0-9_.]/.test(input[i])) {
        s += input[i++];
      }
      tokens.push({ kind: "id", value: s.toLowerCase() });
      continue;
    }
    const two = input.slice(i, i + 2);
    if (["<=", ">=", "==", "!=", "&&", "||"].includes(two)) {
      tokens.push({ kind: "op", value: two });
      i += 2;
      continue;
    }
    if ("+-*/(),?:<>!=".includes(c)) {
      tokens.push({ kind: "op", value: c });
      i++;
      continue;
    }
    i++;
  }
  return tokens;
}

class MolangParser {
  private pos = 0;
  constructor(private tokens: Token[]) {}

  private peek(offset = 0): Token | undefined {
    return this.tokens[this.pos + offset];
  }
  private next(): Token | undefined {
    return this.tokens[this.pos++];
  }
  private matchOp(op: string): boolean {
    const t = this.peek();
    if (t?.kind === "op" && t.value === op) {
      this.pos++;
      return true;
    }
    return false;
  }

  parse(): AstNode {
    const first = this.peek();
    if (first?.kind === "id" && first.value === "return") {
      this.pos++;
      return this.parseTernary();
    }
    const second = this.peek(1);
    if (first?.kind === "id" && second?.kind === "op" && second.value === "=") {
      this.pos += 2;
      return { type: "assign", name: first.value, expr: this.parseTernary() };
    }
    return this.parseTernary();
  }

  private parseTernary(): AstNode {
    const cond = this.parseOr();
    if (this.matchOp("?")) {
      const thenExpr = this.parse();
      this.matchOp(":");
      const elseExpr = this.parse();
      return { type: "ternary", cond, thenExpr, elseExpr };
    }
    return cond;
  }

  private parseOr(): AstNode {
    let left = this.parseAnd();
    while (this.matchOp("||")) {
      left = { type: "bin", op: "||", left, right: this.parseAnd() };
    }
    return left;
  }

  private parseAnd(): AstNode {
    let left = this.parseCmp();
    while (this.matchOp("&&")) {
      left = { type: "bin", op: "&&", left, right: this.parseCmp() };
    }
    return left;
  }

  private parseCmp(): AstNode {
    let left = this.parseAdd();
    while (true) {
      const t = this.peek();
      if (t?.kind === "op" && ["<", "<=", ">", ">=", "==", "!="].includes(t.value)) {
        this.pos++;
        left = { type: "bin", op: t.value, left, right: this.parseAdd() };
      } else {
        break;
      }
    }
    return left;
  }

  private parseAdd(): AstNode {
    let left = this.parseMul();
    while (true) {
      const t = this.peek();
      if (t?.kind === "op" && (t.value === "+" || t.value === "-")) {
        this.pos++;
        left = { type: "bin", op: t.value, left, right: this.parseMul() };
      } else {
        break;
      }
    }
    return left;
  }

  private parseMul(): AstNode {
    let left = this.parseUnary();
    while (true) {
      const t = this.peek();
      if (t?.kind === "op" && (t.value === "*" || t.value === "/")) {
        this.pos++;
        left = { type: "bin", op: t.value, left, right: this.parseUnary() };
      } else {
        break;
      }
    }
    return left;
  }

  private parseUnary(): AstNode {
    if (this.matchOp("-")) return { type: "neg", expr: this.parseUnary() };
    if (this.matchOp("+")) return this.parseUnary();
    if (this.matchOp("!")) return { type: "not", expr: this.parseUnary() };
    return this.parsePrimary();
  }

  private parsePrimary(): AstNode {
    const t = this.next();
    if (!t) return { type: "num", value: 0 };
    if (t.kind === "num") return { type: "num", value: t.value };
    if (t.kind === "id") {
      if (this.matchOp("(")) {
        const args: AstNode[] = [];
        if (!this.matchOp(")")) {
          do {
            args.push(this.parse());
          } while (this.matchOp(","));
          this.matchOp(")");
        }
        return { type: "call", name: t.value, args };
      }
      return { type: "id", name: t.value };
    }
    if (t.kind === "op" && t.value === "(") {
      const inner = this.parse();
      this.matchOp(")");
      return inner;
    }
    return { type: "num", value: 0 };
  }
}

function evalAst(
  node: AstNode,
  ctx: MolangRuntimeContext,
  locals: Record<string, number>
): number {
  switch (node.type) {
    case "num":
      return node.value;
    case "assign": {
      const val = evalAst(node.expr, ctx, locals);
      locals[node.name] = val;
      return val;
    }
    case "id":
      if (node.name in locals) return locals[node.name];
      if (ctx.vars && node.name in ctx.vars) return ctx.vars[node.name];
      switch (node.name) {
        case "q.anim_time":
        case "query.anim_time":
          return ctx.animTime;
        case "q.life_time":
        case "query.life_time":
          return ctx.lifeTime;
        case "q.modified_move_speed":
        case "query.modified_move_speed":
          return ctx.moveSpeed;
        case "math.pi":
          return Math.PI;
        case "true":
          return 1;
        case "false":
          return 0;
        default:
          return 0;
      }
    case "neg":
      return -evalAst(node.expr, ctx, locals);
    case "not":
      return evalAst(node.expr, ctx, locals) === 0 ? 1 : 0;
    case "ternary":
      return evalAst(node.cond, ctx, locals) !== 0
        ? evalAst(node.thenExpr, ctx, locals)
        : evalAst(node.elseExpr, ctx, locals);
    case "bin": {
      const l = evalAst(node.left, ctx, locals);
      const r = evalAst(node.right, ctx, locals);
      switch (node.op) {
        case "+":
          return l + r;
        case "-":
          return l - r;
        case "*":
          return l * r;
        case "/":
          return Math.abs(r) < 1e-9 ? 0 : l / r;
        case "<":
          return l < r ? 1 : 0;
        case "<=":
          return l <= r ? 1 : 0;
        case ">":
          return l > r ? 1 : 0;
        case ">=":
          return l >= r ? 1 : 0;
        case "==":
          return Math.abs(l - r) < 1e-6 ? 1 : 0;
        case "!=":
          return Math.abs(l - r) >= 1e-6 ? 1 : 0;
        case "&&":
          return l !== 0 && r !== 0 ? 1 : 0;
        case "||":
          return l !== 0 || r !== 0 ? 1 : 0;
        default:
          return 0;
      }
    }
    case "call": {
      const a0 = node.args[0] ? evalAst(node.args[0], ctx, locals) : 0;
      const a1 = node.args[1] ? evalAst(node.args[1], ctx, locals) : 0;
      const a2 = node.args[2] ? evalAst(node.args[2], ctx, locals) : 0;
      switch (node.name) {
        case "math.sin":
          return Math.sin(a0 * DEG2RAD);
        case "math.cos":
          return Math.cos(a0 * DEG2RAD);
        case "math.tan":
          return Math.tan(a0 * DEG2RAD);
        case "math.asin":
          return Math.asin(Math.max(-1, Math.min(1, a0))) * RAD2DEG;
        case "math.acos":
          return Math.acos(Math.max(-1, Math.min(1, a0))) * RAD2DEG;
        case "math.atan":
          return Math.atan(a0) * RAD2DEG;
        case "math.atan2":
          return Math.atan2(a0, a1) * RAD2DEG;
        case "math.abs":
          return Math.abs(a0);
        case "math.floor":
          return Math.floor(a0);
        case "math.ceil":
          return Math.ceil(a0);
        case "math.round":
          return Math.round(a0);
        case "math.trunc":
          return Math.trunc(a0);
        case "math.sqrt":
          return Math.sqrt(Math.max(0, a0));
        case "math.exp":
          return Math.exp(a0);
        case "math.ln":
          return a0 > 0 ? Math.log(a0) : 0;
        case "math.pow":
          return Math.pow(a0, a1);
        case "math.min":
          return Math.min(a0, a1);
        case "math.max":
          return Math.max(a0, a1);
        case "math.clamp":
          return Math.max(a1, Math.min(a2, a0));
        case "math.lerp":
          return a0 + (a1 - a0) * a2;
        case "math.hermite_blend": {
          const t = Math.max(0, Math.min(1, a0));
          return 3 * t * t - 2 * t * t * t;
        }
        case "math.die_roll":
          return ((a1 + a2) * 0.5) * Math.max(1, a0);
        case "math.mod":
          return Math.abs(a1) < 1e-9 ? 0 : a0 % a1;
        default:
          return 0;
      }
    }
  }
}

export function evaluateMolang(raw: string | number, ctx: MolangRuntimeContext): number {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : 0;
  }
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const direct = Number(trimmed);
  if (Number.isFinite(direct)) return direct;

  let stmts = compiledCache.get(trimmed);
  if (!stmts) {
    stmts = trimmed
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => new MolangParser(tokenize(s)).parse());
    if (compiledCache.size > 3000) compiledCache.clear();
    compiledCache.set(trimmed, stmts);
  }

  const locals: Record<string, number> = {};
  let lastVal = 0;
  for (const stmt of stmts) {
    lastVal = evalAst(stmt, ctx, locals);
  }
  return Number.isFinite(lastVal) ? lastVal : 0;
}
