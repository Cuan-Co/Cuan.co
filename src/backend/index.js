import { client, data } from './supabase.js';
import { attachPhotoUrls, saveItemPhoto } from './photos.js';
import { shareReceipt } from './receipts.js';
import { imageProblem } from '../lib/images.js';

function unwrap({ data: value, error }) {
  if (error) throw error;
  return value;
}

export const backend = {
  ...data,
  shareReceipt,

  getSession: async () => unwrap(await client.auth.getSession()).session,
  // Supabase holds its auth lock while this callback runs, so the work is deferred.
  onAuthChange: callback => {
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => callback(session), 0);
    });
    return () => subscription.unsubscribe();
  },
  signIn: async (email, password) =>
    unwrap(await client.auth.signInWithPassword({ email, password })).session,
  signUp: async (name, email, password, code) =>
    unwrap(await client.auth.signUp({ email, password, options: { data: { full_name: name, business_code: code } } })).session,
  signOut: async () => { unwrap({ data: null, ...(await client.auth.signOut()) }); },
  /** Returns 'needs-code' while a pending registration is not tied to a business. */
  registrationStatus: async userId => {
    const read = columns => client.from('registration_requests').select(columns).eq('user_id', userId).maybeSingle();
    let reply = await read('status, business_id');
    // 42703: the business_id column is missing until migration 202612240002 has run.
    if (reply.error?.code === '42703') reply = await read('status');
    const request = unwrap(reply);
    if (request?.status === 'pending' && request.business_id === null) return 'needs-code';
    return request?.status || 'none';
  },
  submitRegistrationCode: async code =>
    unwrap(await client.rpc('submit_registration_code', { p_code: code })),
  getRegistrationCode: async businessId =>
    unwrap(await client.rpc('admin_get_registration_code', { p_business_id: businessId })),

  loadBusiness: async (businessId, role) => {
    const loaded = await data.loadBusiness(businessId, role);
    await attachPhotoUrls(loaded.data.items);
    return loaded;
  },
  saveItem: async (businessId, next, previous, photo = {}) => {
    const problem = photo.file && imageProblem(photo.file);
    if (problem) throw new Error(problem);
    const itemId = await data.saveItem(businessId, next, previous);
    return saveItemPhoto(businessId, itemId, previous?.imagePath || '', photo);
  },

  listPending: async businessId =>
    unwrap(await client.rpc('admin_list_pending_registrations', { p_business_id: businessId })) || [],
  listMembers: async businessId =>
    unwrap(await client.rpc('admin_list_business_users', { p_business_id: businessId })) || [],
  // Leaving out the default role keeps this working before migration 202612270003 has run.
  approveUser: async (businessId, userId, role) =>
    unwrap(await client.rpc('approve_registration', { p_business_id: businessId, p_user_id: userId, ...(role !== 'cashier' && { p_role: role }) })),
  rejectUser: async userId =>
    unwrap(await client.rpc('reject_registration', { p_user_id: userId })),
  setMemberRole: async (businessId, userId, role) =>
    unwrap(await client.rpc('set_business_member_role', { p_business_id: businessId, p_user_id: userId, p_role: role }))
};
