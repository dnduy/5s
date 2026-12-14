// Import file này (không import bus.ts trực tiếp) để chắc chắn handler đã đăng ký trước khi emit.
import "./handlers";
export { emit, type DomainEvents, type EventName } from "./bus";
