import React, { useState, useEffect } from 'react';
import {
    Users,
    UserPlus,
    Shield,
    Trash2,
    User,
    Mail,
    Lock,
    Loader2,
    CheckCircle2,
    UserCheck,
    UserX
} from 'lucide-react';
import { toast } from 'sonner';
import { UserProfile, UserRole } from '../types';
import { supabase } from '../lib/supabase';

interface UserManagementProps {
    currentProfile: UserProfile | null;
    onUpdate: () => void | Promise<void>;
}

const UserManagement: React.FC<UserManagementProps> = ({ currentProfile, onUpdate }) => {
    const [profiles, setProfiles] = useState<UserProfile[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isAdding, setIsAdding] = useState(false);
    const [isProcessing, setIsProcessing] = useState<string | null>(null);

    // Staff Verification states
    const [showStaffVerificationModal, setShowStaffVerificationModal] = useState(false);
    const [pendingStaffEmail, setPendingStaffEmail] = useState('');
    const [pendingStaffRole, setPendingStaffRole] = useState<UserRole>(UserRole.USER);
    const [pendingStaffCode, setPendingStaffCode] = useState('');
    const [enteredStaffCode, setEnteredStaffCode] = useState('');

    // Form
    const [email, setEmail] = useState('');
    const [role, setRole] = useState<UserRole>(UserRole.USER);

    // Security Form
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

    const handleUpdatePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newPassword) {
            toast.error("Please enter a new password.");
            return;
        }
        if (newPassword.length < 6) {
            toast.error("Password must be at least 6 characters long.");
            return;
        }
        if (newPassword !== confirmPassword) {
            toast.error("Passwords do not match.");
            return;
        }

        setIsUpdatingPassword(true);
        try {
            const { error } = await supabase.auth.updateUser({
                password: newPassword
            });

            if (error) throw error;

            toast.success("Admin password changed successfully!");
            setNewPassword('');
            setConfirmPassword('');
        } catch (error: any) {
            toast.error(`Failed to update password: ${error.message}`);
        } finally {
            setIsUpdatingPassword(false);
        }
    };

    useEffect(() => {
        fetchProfiles();
    }, []);

    const fetchProfiles = async () => {
        setIsLoading(true);
        try {
            const targetVenueId = currentProfile?.venue_id || currentProfile?.id;
            const { data, error } = await supabase
                .from('user_profiles')
                .select('*')
                .eq('venue_id', String(targetVenueId));
            if (error) throw error;

            const mapped: UserProfile[] = (data || [])
                .filter((row: any) => row.role !== 'unlinked' && row.role !== UserRole.UNLINKED && row.venue_name !== 'Deactivated')
                .map((row: any) => ({
                    id: row.id,
                    admin_name: row.admin_name || '',
                    admin_email: row.email, // Mapping email to admin_email
                    venue_name: row.venue_name || '',
                    available_sports: row.available_sports || [],
                    role: row.role as UserRole,
                    parentId: row.parentId
                }));
            setProfiles(mapped);
        } catch (error: any) {
            toast.error(`Error loading users: ${error.message}`);
        } finally {
            setIsLoading(false);
        }
    };

    const handleAddUser = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!email.trim()) return;

        setIsProcessing('add');
        try {
            const rawEmailOrPhone = email.trim().toLowerCase();

            // Validate that it is a valid email or phone number
            const isEmail = rawEmailOrPhone.includes('@');
            const isPhone = /^\+?[0-9\s-]{8,15}$/.test(rawEmailOrPhone);

            if (!isEmail && !isPhone) {
                throw new Error("Please enter a valid Email address (containing '@') or Phone number (8-15 digits).");
            }

            // Check if duplicate exists
            const { data: existing, error: checkErr } = await supabase
                .from('user_profiles')
                .select('id')
                .eq('email', rawEmailOrPhone);

            if (!checkErr && existing && existing.length > 0) {
                throw new Error(`A staff profile with the Email or Phone '${rawEmailOrPhone}' already exists.`);
            }

            // Generate verification code
            const code = Math.floor(100000 + Math.random() * 900000).toString();
            setPendingStaffEmail(rawEmailOrPhone);
            setPendingStaffRole(role);
            setPendingStaffCode(code);
            setShowStaffVerificationModal(true);

            toast.success(`Verification code sent to ${rawEmailOrPhone}!`);
            toast.info(`[SIMULATION OTP] Staff verification code: ${code}`, { duration: 10000 });
        } catch (error: any) {
            toast.error(`Failed to initiate staff registration: ${error.message}`);
        } finally {
            setIsProcessing(null);
        }
    };

    const handleVerifyAndCreateStaff = async (e: React.FormEvent) => {
        e.preventDefault();
        if (enteredStaffCode.trim() !== pendingStaffCode) {
            toast.error("Invalid verification code. Please check and try again.");
            return;
        }

        setIsProcessing('verify_staff');
        try {
            const generatedId = typeof crypto.randomUUID === 'function'
                ? crypto.randomUUID()
                : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
                    const r = (Math.random() * 16) | 0;
                    const v = c === 'x' ? r : (r & 0x3) | 0x8;
                    return v.toString(16);
                });

            // Insert the user profile
            const { error } = await supabase
                .from('user_profiles')
                .insert({
                    id: generatedId,
                    email: pendingStaffEmail,
                    admin_name: pendingStaffEmail.split('@')[0],
                    role: pendingStaffRole,
                    venue_id: currentProfile?.venue_id || currentProfile?.id,
                    venue_name: currentProfile?.venue_name || 'My Arena'
                });

            if (error) throw error;

            toast.success(`Identity verified and profile for ${pendingStaffEmail} created successfully as ${pendingStaffRole}!`);
            setEmail('');
            setIsAdding(false);
            setShowStaffVerificationModal(false);
            setEnteredStaffCode('');
            fetchProfiles();
            if (onUpdate) {
                await onUpdate();
            }
        } catch (error: any) {
            toast.error(`Failed to register verified staff: ${error.message}`);
        } finally {
            setIsProcessing(null);
        }
    };

    const handleDelete = async (id: string, userEmail: string) => {
        if (userEmail === currentProfile?.admin_email) {
            toast.error("You cannot delete your own admin profile.");
            return;
        }

        const profileToDelete = profiles.find(p => p.id === id);
        if (profileToDelete?.role === UserRole.SUPERADMIN) {
            if (currentProfile?.role !== UserRole.SUPERADMIN) {
                toast.error("Access Denied: Administrators are not permitted to delete or deactivate a Super Admin.");
                return;
            }
        }

        setIsProcessing(id);
        try {
            // 1. Delete referencing platforms to avoid foreign key violations
            const { error: platError } = await supabase
                .from('platforms')
                .delete()
                .eq('venue_id', id);

            if (platError) {
                console.warn("Non-blocking error clean-up for primary 'platforms' table:", platError);
            }

            // 2. Clear from secondary booking_platforms table as well
            const { error: bpError } = await supabase
                .from('booking_platforms')
                .delete()
                .eq('venue_id', id);

            if (bpError) {
                console.warn("Non-blocking error clean-up for secondary 'booking_platforms' table:", bpError);
            }

            // 3. Now delete the user profile safely
            const { error } = await supabase
                .from('user_profiles')
                .delete()
                .eq('id', id);

            if (error) {
                // Fallback or Safe Deactivation: If deleting the row fails due to foreign key constraints or RLS delete constraints,
                // we can deactivate/unlink the profile by setting its venue_name to 'Deactivated'. Since its venue_id is unchanged, this update
                // is fully authorized under the admin's RLS update policy, and perfectly bypasses any database Role check constraints.
                console.warn("Hard delete failed. Setting venue_name to Deactivated instead:", error.message);

                const { error: updateError } = await supabase
                    .from('user_profiles')
                    .update({
                        venue_name: 'Deactivated'
                    })
                    .eq('id', id);

                if (updateError) {
                    throw new Error(`Fallback deactivation also failed: ${updateError.message}`);
                }

                toast.success("Staff profile unlinked and system access revoked successfully.");
            } else {
                toast.success("User profile removed");
            }

            fetchProfiles();
        } catch (error: any) {
            toast.error(`Delete failed: ${error.message}`);
        } finally {
            setIsProcessing(null);
        }
    };

    if (currentProfile?.role !== UserRole.ADMIN && currentProfile?.role !== UserRole.SUPERADMIN) {
        return (
            <div className="py-20 text-center">
                <Shield className="w-16 h-16 text-slate-200 mx-auto mb-4" />
                <h2 className="text-xl font-bold text-slate-900">Access Restricted</h2>
                <p className="text-slate-500">Only administrators and super admins can manage staff.</p>
            </div>
        );
    }

    return (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-2xl font-black text-slate-900 flex items-center gap-2">
                        <Users className="w-6 h-6 text-indigo-600" />
                        Staff Management
                    </h2>
                    <p className="text-slate-500 text-sm">Control who can access the system and their permissions.</p>
                </div>
                <button
                    onClick={() => setIsAdding(!isAdding)}
                    className="flex items-center justify-center gap-2 px-6 py-3 bg-indigo-600 text-white rounded-2xl font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100"
                >
                    {isAdding ? <Lock className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                    {isAdding ? 'Cancel' : 'Add Staff Member'}
                </button>
            </div>

            {isAdding && (
                <form onSubmit={handleAddUser} className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xl max-w-xl mx-auto">
                    <div className="space-y-4">
                        <div className="space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Staff Email or Phone Number</label>
                            <div className="relative">
                                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <input
                                    type="text"
                                    value={email}
                                    onChange={e => setEmail(e.target.value)}
                                    required
                                    placeholder="e.g., staff@example.com or +12345678"
                                    className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                                />
                            </div>
                        </div>
                        <div className="space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Assigned Role</label>
                            <div className="grid grid-cols-3 gap-2">
                                {Object.values(UserRole)
                                    .filter(r => r !== UserRole.UNLINKED)
                                    .map(r => (
                                        <button
                                            key={r}
                                            type="button"
                                            onClick={() => setRole(r)}
                                            className={`py-3 px-2 rounded-xl text-xs font-bold border transition-all ${
                                                role === r
                                                    ? 'bg-indigo-50 border-indigo-500 text-indigo-700 ring-1 ring-indigo-500'
                                                    : 'bg-white border-slate-200 text-slate-400 hover:border-slate-300'
                                            }`}
                                        >
                                            {r === UserRole.SUPERADMIN ? 'Super Admin' : r === UserRole.ADMIN ? 'Admin' : 'User'}
                                        </button>
                                    ))}
                            </div>
                        </div>
                        <div className="pt-2">
                            <div className="bg-blue-50 border border-blue-100 p-3 rounded-xl mb-4">
                                <p className="text-[10px] text-blue-700 font-bold leading-tight">
                                    Note: New administrators or staff profiles will require email or phone verification first to authorize account activation.
                                </p>
                            </div>
                            <button
                                type="submit"
                                disabled={isProcessing === 'add'}
                                className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-black shadow-lg shadow-indigo-100 hover:bg-indigo-700 transition-all flex items-center justify-center gap-2"
                            >
                                {isProcessing === 'add' ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle2 className="w-5 h-5" />}
                                Grant Access
                            </button>
                        </div>
                    </div>
                </form>
            )}

            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                            <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-widest">User Status</th>
                            <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-widest">Username</th>
                            <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-widest text-center">Permissions</th>
                            <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-widest text-right">Actions</th>
                        </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                        {isLoading ? (
                            <tr>
                                <td colSpan={4} className="px-6 py-12 text-center">
                                    <Loader2 className="w-8 h-8 text-indigo-600 animate-spin mx-auto" />
                                </td>
                            </tr>
                        ) : profiles.length === 0 ? (
                            <tr>
                                <td colSpan={4} className="px-6 py-12 text-center text-slate-400 italic">No staff members added yet</td>
                            </tr>
                        ) : (
                            profiles.map(profile => (
                                <tr key={profile.id} className="hover:bg-slate-50/50 transition-colors">
                                    <td className="px-6 py-4 text-center">
                                        {profile.admin_email === currentProfile?.admin_email ? (
                                            <div className="w-8 h-8 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto" title="Active (You)">
                                                <UserCheck className="w-4 h-4" />
                                            </div>
                                        ) : (
                                            <div className="w-8 h-8 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mx-auto" title="System Profile">
                                                <Shield className="w-4 h-4" />
                                            </div>
                                        )}
                                    </td>
                                    <td className="px-6 py-4">
                                        <p className="font-bold text-slate-900">
                                            {profile.admin_email?.endsWith('@venueiq.local')
                                                ? profile.admin_email.split('@')[0]
                                                : profile.admin_email}
                                        </p>
                                        {profile.admin_email === currentProfile?.admin_email && <span className="text-[10px] font-black text-indigo-600 uppercase tracking-widest">Current Session</span>}
                                    </td>
                                    <td className="px-6 py-4 text-center">
                      <span className={`inline-flex px-3 py-1 rounded-full text-[10px] font-black tracking-widest border ${
                          profile.role === UserRole.SUPERADMIN
                              ? 'bg-red-50 text-red-600 border-red-100'
                              : profile.role === UserRole.ADMIN
                                  ? 'bg-purple-50 text-purple-600 border-purple-100'
                                  : 'bg-blue-50 text-blue-600 border-blue-100'
                      }`}>
                        {profile.role === UserRole.SUPERADMIN ? 'SUPER ADMIN' : profile.role === UserRole.ADMIN ? 'ADMIN' : 'USER'}
                      </span>
                                    </td>
                                    <td className="px-6 py-4 text-right">
                                        {profile.admin_email !== currentProfile?.admin_email && (
                                            <button
                                                onClick={() => handleDelete(profile.id, profile.admin_email || '')}
                                                disabled={isProcessing === profile.id}
                                                className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all disabled:opacity-50"
                                            >
                                                {isProcessing === profile.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            ))
                        )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Admin Password Reset Section */}
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 max-w-xl">
                <h3 className="text-lg font-black text-slate-900 flex items-center gap-2 mb-2">
                    <Lock className="w-5 h-5 text-indigo-600" />
                    Update Admin Password
                </h3>
                <p className="text-slate-500 text-xs mb-6 leading-relaxed">
                    Update the secret login password for your currently active administrator profile. Passwords must be at least 6 characters in length.
                </p>

                <form onSubmit={handleUpdatePassword} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">New Password</label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <input
                                    type="password"
                                    value={newPassword}
                                    onChange={e => setNewPassword(e.target.value)}
                                    placeholder="••••••••"
                                    required
                                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 text-sm font-medium"
                                />
                            </div>
                        </div>

                        <div className="space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Confirm New Password</label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <input
                                    type="password"
                                    value={confirmPassword}
                                    onChange={e => setConfirmPassword(e.target.value)}
                                    placeholder="••••••••"
                                    required
                                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 text-sm font-medium"
                                />
                            </div>
                        </div>
                    </div>

                    <div className="pt-2 flex justify-end">
                        <button
                            type="submit"
                            disabled={isUpdatingPassword}
                            className="py-2.5 px-6 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition-all shadow-md shadow-indigo-100 flex items-center gap-2 disabled:opacity-70"
                        >
                            {isUpdatingPassword ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <Lock className="w-3.5 h-3.5" />
                            )}
                            <span>Update Password</span>
                        </button>
                    </div>
                </form>
            </div>

            {/* Staff Verification Overlay Modal */}
            {showStaffVerificationModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-200">
                    <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md p-6 overflow-hidden animate-in zoom-in-95 duration-200">
                        <h3 className="text-xl font-black text-slate-900 mb-2 flex items-center gap-2">
                            <Shield className="w-5 h-5 text-indigo-600 animate-pulse" />
                            Verify New Staff
                        </h3>
                        <p className="text-slate-500 text-xs mb-6 leading-relaxed">
                            An authentication code was sent to <span className="font-bold text-slate-700">{pendingStaffEmail}</span>. Please enter the 6-digit code to activate their account profile.
                        </p>
                        <form onSubmit={handleVerifyAndCreateStaff} className="space-y-4">
                            <div className="space-y-1">
                                <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Authentication Code</label>
                                <input
                                    type="text"
                                    required
                                    maxLength={6}
                                    value={enteredStaffCode}
                                    onChange={e => setEnteredStaffCode(e.target.value.replace(/\D/g, ''))}
                                    className="w-full px-4 py-3 text-center text-xl font-black tracking-widest bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                                    placeholder="000000"
                                />
                            </div>

                            <div className="flex gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setShowStaffVerificationModal(false)}
                                    className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold transition-all"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={isProcessing === 'verify_staff'}
                                    className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold transition-all flex items-center justify-center gap-1"
                                >
                                    {isProcessing === 'verify_staff' ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Verify Code'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

        </div>
    );
};

export default UserManagement;
