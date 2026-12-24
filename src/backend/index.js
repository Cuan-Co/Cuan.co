import { client, data } from './supabase.js';
import { attachPhotoUrls, saveItemPhoto } from './photos.js';
import { imageProblem } from '../lib/images.js';

function unwrap({ data: value, error }) {
  if (error) throw error;
  return value;
}

export const backend = {
  ...data,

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
  signUp: async (name, email, password) =>
    unwrap(await client.auth.signUp({ email, password, options: { data: { full_name: name } } })).session,
  signOut: async () => { unwrap({ data: null, ...(await client.auth.signOut()) }); },
  registrationStatus: async userId =>
    unwrap(await client.from('registration_requests').select('status').eq('user_id', userId).maybeSingle())?.status || 'none',

  loadBusiness: async businessId => {
    const loaded = await data.loadBusiness(businessId);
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
  approveUser: async (businessId, userId) =>
    unwrap(await client.rpc('approve_registration', { p_business_id: businessId, p_user_id: userId })),
  rejectUser: async userId =>
    unwrap(await client.rpc('reject_registration', { p_user_id: userId })),
  setMemberRole: async (businessId, userId, role) =>
    unwrap(await client.rpc('set_business_member_role', { p_business_id: businessId, p_user_id: userId, p_role: role }))
};
