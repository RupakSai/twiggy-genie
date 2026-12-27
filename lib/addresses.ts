import type { Prisma, User } from '@prisma/client';
import type { z } from 'zod';
import { publicProfile } from './auth';
import { lockUser } from './commerce';
import { deliveryStates, savedAddressInput } from './contracts';
import { AppError, db } from './db';
import { nearestMarket } from './location';

const selectAddress = {
  id: true, label: true, house: true, street: true, locality: true, city: true, state: true,
  postalCode: true, landmark: true, lat: true, lng: true, pinSource: true, isDefault: true,
} satisfies Prisma.SavedAddressSelect;
type Address = Prisma.SavedAddressGetPayload<{ select: typeof selectAddress }>;
type Input = z.output<typeof savedAddressInput>;
type Mutation = { op: 'save'; id?: string; input: Input; activate: boolean }
  | { op: 'select' | 'default' | 'delete'; id: string };

function deliveryText(address: Pick<Address, 'house' | 'street' | 'locality' | 'state' | 'postalCode' | 'landmark'>) {
  return [[address.house, address.street].filter(Boolean).join(' '), address.locality,
    [address.state, address.postalCode].filter(Boolean).join(' '), address.landmark && 'Near ' + address.landmark].filter(Boolean).join(', ');
}

async function syncDelivery(tx: Prisma.TransactionClient, user: User, address: Address | null) {
  const next = {
    activeAddressId: address?.id ?? null, address: address ? deliveryText(address) : '',
    city: address?.city ?? user.city, lat: address?.lat ?? null, lng: address?.lng ?? null,
  };
  if (next.activeAddressId === user.activeAddressId && next.address === user.address && next.city === user.city
      && next.lat === user.lat && next.lng === user.lng) return user;
  if (user.chatUntil && user.chatUntil > new Date()) {
    throw new AppError('CHAT_BUSY', 'Wait for Genie to finish before switching delivery addresses.', 409);
  }
  return tx.user.update({ where: { id: user.id }, data: {
    ...next, cartRevision: { increment: 1 },
  } });
}

export function listAddresses(userId: string, tx: Prisma.TransactionClient = db) {
  return tx.savedAddress.findMany({ where: { userId }, select: selectAddress, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }] });
}

export async function changeAddress(userId: string, action: Mutation, account?: {
  name: string; diet: string; allergens: string[]; budget: number | null;
}) {
  return db.$transaction(async tx => {
    let user = await lockUser(tx, userId);
    const records = await listAddresses(userId, tx);
    const previous = action.id ? records.find(record => record.id === action.id) : undefined;
    if (action.id && !previous) throw new AppError('ADDRESS_NOT_FOUND', 'Saved address was not found.', 404);
    if (action.op === 'save') {
      if (!previous && records.length >= 20) throw new AppError('ADDRESS_LIMIT', 'You can save up to 20 addresses.');
      const { confirmed_pin, ...fields } = action.input;
      let { lat, lng, pinSource } = fields;
      const changed = previous && (previous.city !== fields.city || ['house', 'street', 'locality', 'postalCode'].some(part => {
        const key = part as 'house' | 'street' | 'locality' | 'postalCode';
        return previous[key] !== fields[key];
      }));
      if (changed && !confirmed_pin) { lat = null; lng = null; }
      if (lat === null || lng === null) pinSource = 'approximate';
      else {
        const market = nearestMarket({ lat, lng });
        if (market.city !== fields.city || market.distance > 45) {
          throw new AppError('LOCATION_CITY', 'This pin is outside the selected delivery city. Review the city or choose a new pin.', 422);
        }
        if (pinSource === 'approximate') pinSource = 'manual';
      }
      const data = { ...fields, state: deliveryStates[fields.city], lat, lng, pinSource };
      const address = previous
        ? await tx.savedAddress.update({ where: { id: previous.id }, data, select: selectAddress })
        : await tx.savedAddress.create({ data: { ...data, userId, isDefault: !records.length }, select: selectAddress });
      if (action.activate || !user.activeAddressId || user.activeAddressId === address.id) user = await syncDelivery(tx, user, address);
    } else if (previous) {
      if (action.op === 'select') user = await syncDelivery(tx, user, previous);
      if (action.op === 'default' && !previous.isDefault) {
        await tx.savedAddress.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
        await tx.savedAddress.update({ where: { id: previous.id }, data: { isDefault: true } });
      }
      if (action.op === 'delete') {
        const replacement = records.find(record => record.id !== previous.id) ?? null;
        await tx.savedAddress.delete({ where: { id: previous.id } });
        if (previous.isDefault && replacement) {
          await tx.savedAddress.update({ where: { id: replacement.id }, data: { isDefault: true } });
        }
        if (user.activeAddressId === previous.id) user = await syncDelivery(tx, user, replacement);
      }
    }
    if (account) user = await tx.user.update({
      where: { id: user.id }, data: { ...account, cartRevision: { increment: 1 } },
    });
    return { profile: publicProfile(user), addresses: await listAddresses(userId, tx) };
  });
}
