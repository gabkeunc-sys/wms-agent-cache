// 오프라인 쓰기 명령 대기열
// 등록·확정·이동·취소처럼 데이터를 바꾸는 명령은 클라우드 LLM이 끊긴 동안 바로 실행하지 않고 대기열에 넣는다.
// 연결이 돌아오면 명령마다 사용자 확인을 받아 실행하거나 버린다. (브라우저·Node 공용, 저장은 호출 측이 맡는다)

export class MutationQueue {
  constructor() { this.items = []; this.seq = 0; }

  // cmd: { intent, slots, text } — nl.js의 업무 명령 판정 결과
  enqueue(cmd, now = Date.now()) {
    const it = { id: ++this.seq, intent: cmd.intent, slots: cmd.slots || {}, text: cmd.text || '', queuedAt: now, state: 'queued' };
    this.items.push(it);
    return it;
  }

  pending() { return this.items.filter(x => x.state === 'queued'); }

  // confirm(item) → Promise<boolean>, exec(item) → Promise. 확인을 거친 명령만 실행한다.
  async flush(confirm, exec) {
    const out = { done: 0, dropped: 0, failed: 0 };
    for (const it of this.pending()) {
      let ok = false;
      try { ok = await confirm(it); } catch (e) { ok = false; }
      if (!ok) { it.state = 'dropped'; out.dropped++; continue; }
      try { await exec(it); it.state = 'done'; out.done++; } catch (e) { it.state = 'failed'; it.error = String(e && e.message || e); out.failed++; }
    }
    return out;
  }

  toJSON() { return { seq: this.seq, items: this.items }; }
  load(j) { if (j) { this.seq = j.seq || 0; this.items = j.items || []; } }
}
