import { NO_TEXT } from '../contract.js';

export interface IpAddress {
  bits: number;
  value: bigint;
}

export interface IpRange {
  network: IpAddress;
  prefix: number;
}

// Constraint: RFC 791 and RFC 4291 §2.2 text forms, RFC 4632 CIDR.
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const HEXTET = /^[\da-f]{1,4}$/i;
const CIDR = /^([^/]+)\/(\d{1,3})$/;
const COMPRESSED = /::/;
const GROUP_SEPARATOR = /:/;
// Constraint: a dual-stack Node socket reports an IPv4 visitor as `::ffff:a.b.c.d`; ranges publish it as IPv4.
const IPV4_MAPPED = /^::ffff:(?=\d+\.)/i;

function joined(parts: number[], width: bigint): bigint {
  return parts.reduce((sum, part) => (sum << width) | BigInt(part), 0n);
}

function ipv4Of(text: string): IpAddress | undefined {
  const octets = IPV4.exec(text)?.slice(1).map(Number);

  return octets?.every((octet) => octet < 256)
    ? { bits: 32, value: joined(octets, 8n) }
    : undefined;
}

function hextetsOf(half: string): string[] {
  return half === NO_TEXT ? [] : half.split(GROUP_SEPARATOR);
}

function hexOf(group: string): number {
  return parseInt(group, 16);
}

function ipv6Of(text: string): IpAddress | undefined {
  const halves = text.split(COMPRESSED).map(hextetsOf);
  const [head = [], tail = []] = halves;
  const written = [...head, ...tail];
  const gap = 8 - written.length;

  // Constraint: `::` stands for at least one group and appears at most once (RFC 4291 §2.2).
  const isAddress =
    halves.length <= 2 &&
    (halves.length === 1 ? gap === 0 : gap > 0) &&
    written.every((group) => HEXTET.test(group));

  const groups = [
    ...head.map(hexOf),
    ...Array<number>(Math.max(gap, 0)).fill(0),
    ...tail.map(hexOf),
  ];

  return isAddress ? { bits: 128, value: joined(groups, 16n) } : undefined;
}

export function ipAddressOf(text: string): IpAddress | undefined {
  const address = text.replace(IPV4_MAPPED, NO_TEXT);

  return ipv4Of(address) ?? ipv6Of(address);
}

export function ipRangeOf(cidr: string): IpRange | undefined {
  const [, address = NO_TEXT, prefixText] = CIDR.exec(cidr) ?? [];
  const network = ipAddressOf(address);
  const prefix = Number(prefixText);

  return network !== undefined && prefix <= network.bits
    ? { network, prefix }
    : undefined;
}

export function isInRange(address: IpAddress, range: IpRange): boolean {
  const { network, prefix } = range;

  const shift = BigInt(network.bits - prefix);

  return (
    address.bits === network.bits &&
    address.value >> shift === network.value >> shift
  );
}
