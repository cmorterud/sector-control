const inputsPerSecond = 45;
const burst = 30;

export class InputRate {
  private available = burst;

  constructor(private updatedAt: number) {}

  take(now: number) {
    if (now > this.updatedAt) {
      this.available = Math.min(burst, this.available + (now - this.updatedAt) * inputsPerSecond / 1000);
      this.updatedAt = now;
    }
    if (this.available < 1) return false;
    this.available--;
    return true;
  }
}
