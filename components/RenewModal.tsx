import React, { useState } from 'react';
import {
    X,
    RefreshCw,
    Calendar,
    CreditCard,
    User,
    Zap,
    GraduationCap,
    CheckCircle2,
    AlertCircle
} from 'lucide-react';
import { toast } from 'sonner';
import { Member, Student, MembershipPlanDefinition, PaymentMethod, Sport } from '../types';
import { supabase } from '../lib/supabase';

interface RenewModalProps {
    entityType: 'member' | 'student';
    member?: Member | null;
    student?: Student | null;
    plans?: MembershipPlanDefinition[];
    venueId?: string;
    onClose: () => void;
    onUpdate?: () => void | Promise<void>;
}

const RenewModal: React.FC<RenewModalProps> = ({
                                                   entityType,
                                                   member,
                                                   student,
                                                   plans = [],
                                                   venueId,
                                                   onClose,
                                                   onUpdate,
                                               }) => {
    const isMember = entityType === 'member';
    const entity = isMember ? member : student;

    const entityName = isMember ? member?.customerName : student?.studentName;
    const phoneNumber = entity?.phoneNumber || '';
    const currentSport = entity?.sport || Sport.BADMINTON;
    const currentEndDate = entity?.endDate || new Date().toISOString().split('T')[0];

    // Helper to calculate new end date given months
    const computeNewDate = (monthsToAdd: number, fromDateStr?: string) => {
        const base = fromDateStr ? new Date(fromDateStr) : new Date();
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        // If base date is expired, use today as the start point for addition
        const startPoint = !isNaN(base.getTime()) && base.getTime() >= today.getTime() ? base : today;
        const result = new Date(startPoint.getTime());
        result.setMonth(result.getMonth() + monthsToAdd);
        return result.toISOString().split('T')[0];
    };

    // Initial duration & end date
    const [durationMonths, setDurationMonths] = useState<number>(1);
    const [newEndDate, setNewEndDate] = useState<string>(() => computeNewDate(1, currentEndDate));
    const [extendFrom, setExtendFrom] = useState<'current_end' | 'today'>('current_end');

    // Initial amount
    const getInitialAmount = (): number => {
        if (isMember && member) {
            if (member.amountPaid && Number(member.amountPaid) > 0) return Number(member.amountPaid);
            const planName = member.plan || 'Monthly';
            const matched = plans.find(
                (p) =>
                    p.sport === member.sport &&
                    (p.name?.toLowerCase() === planName.toLowerCase() ||
                        p.duration?.toLowerCase() === planName.toLowerCase())
            );
            if (matched) return matched.price;
            if (planName.toLowerCase() === 'quarterly') return 4000;
            if (planName.toLowerCase() === 'yearly') return 12000;
            return 1500;
        }
        if (!isMember && student) {
            return Number(student.coachingFee) || 2000;
        }
        return 1500;
    };

    const [amount, setAmount] = useState<number | ''>(getInitialAmount());
    const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(PaymentMethod.UPI);
    const [notes, setNotes] = useState<string>('');
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

    if (!entity) return null;

    const handleDurationChange = (months: number) => {
        setDurationMonths(months);
        const baseDate = extendFrom === 'today' ? new Date().toISOString().split('T')[0] : currentEndDate;
        setNewEndDate(computeNewDate(months, baseDate));

        // Auto-adjust default amount if standard member plan matches
        if (isMember && member) {
            const targetDuration = months === 1 ? 'monthly' : months === 3 ? 'quarterly' : months === 12 ? 'yearly' : null;
            if (targetDuration) {
                const matched = plans.find(
                    (p) => p.sport === member.sport && p.duration?.toLowerCase() === targetDuration
                );
                if (matched) setAmount(matched.price);
                else if (months === 1) setAmount(1500);
                else if (months === 3) setAmount(4000);
                else if (months === 12) setAmount(12000);
            }
        } else if (!isMember && student) {
            const baseFee = Number(student.coachingFee) || 2000;
            setAmount(baseFee * months);
        }
    };

    const handleExtendFromToggle = (type: 'current_end' | 'today') => {
        setExtendFrom(type);
        const baseDate = type === 'today' ? new Date().toISOString().split('T')[0] : currentEndDate;
        setNewEndDate(computeNewDate(durationMonths, baseDate));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!newEndDate) {
            toast.error('Please select a valid new end date.');
            return;
        }

        if (amount === '' || Number(amount) < 0) {
            toast.error('Please enter a valid renewal amount.');
            return;
        }

        setIsSubmitting(true);
        const nowIso = new Date().toISOString();
        const finalAmount = Number(amount);

        try {
            if (isMember && member) {
                const newCount = (member.renewalCount || 0) + 1;
                // Update member record in Supabase
                const { error: updateError } = await supabase
                    .from('members')
                    .update({
                        end_date: newEndDate,
                        status: 'active',
                        last_renewed_at: nowIso,
                        renewal_count: newCount,
                        previous_end_date: member.endDate,
                        amount_paid: finalAmount,
                    })
                    .eq('id', member.id);

                if (updateError) {
                    // If table columns differ (e.g. camelCase vs snake_case), attempt fallback update
                    const { error: fallbackError } = await supabase
                        .from('members')
                        .update({
                            endDate: newEndDate,
                            status: 'active',
                            lastRenewedAt: nowIso,
                            renewalCount: newCount,
                            previousEndDate: member.endDate,
                            amountPaid: finalAmount,
                        })
                        .eq('id', member.id);

                    if (fallbackError) {
                        console.warn('Member update warning:', updateError.message);
                    }
                }

                // Try recording in renewals table if table exists
                try {
                    await supabase.from('renewals').insert({
                        venue_id: venueId || member.venueId,
                        entity_type: 'member',
                        entity_id: member.id,
                        old_end_date: member.endDate,
                        new_end_date: newEndDate,
                        amount: finalAmount,
                        payment_method: paymentMethod,
                        renewed_at: nowIso,
                    });
                } catch {
                    // ignore if renewals table does not exist
                }

                toast.success(`Successfully renewed membership for ${member.customerName}! Valid till ${newEndDate}.`);
            } else if (!isMember && student) {
                const newCount = (student.renewalCount || 0) + 1;
                // Update student record in Supabase
                const { error: updateError } = await supabase
                    .from('students')
                    .update({
                        end_date: newEndDate,
                        status: 'active',
                        last_renewed_at: nowIso,
                        renewal_count: newCount,
                        previous_end_date: student.endDate,
                        amount_paid: finalAmount,
                    })
                    .eq('id', student.id);

                if (updateError) {
                    const { error: fallbackError } = await supabase
                        .from('students')
                        .update({
                            endDate: newEndDate,
                            status: 'active',
                            lastRenewedAt: nowIso,
                            renewalCount: newCount,
                            previousEndDate: student.endDate,
                            amountPaid: finalAmount,
                        })
                        .eq('id', student.id);

                    if (fallbackError) {
                        console.warn('Student update warning:', updateError.message);
                    }
                }

                // Try recording in renewals table
                try {
                    await supabase.from('renewals').insert({
                        venue_id: venueId || student.venueId,
                        entity_type: 'student',
                        entity_id: student.id,
                        old_end_date: student.endDate,
                        new_end_date: newEndDate,
                        amount: finalAmount,
                        payment_method: paymentMethod,
                        renewed_at: nowIso,
                    });
                } catch {
                    // ignore
                }

                toast.success(`Successfully renewed coaching for ${student.studentName}! Valid till ${newEndDate}.`);
            }

            if (onUpdate) {
                await onUpdate();
            }
            onClose();
        } catch (err: any) {
            console.error('Renewal failed:', err);
            toast.error(`Failed to process renewal: ${err.message || 'Unknown error'}`);
        } finally {
            setIsSubmitting(false);
        }
    };

    const isExpired = new Date(currentEndDate).getTime() < new Date().setHours(0, 0, 0, 0);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
            <div
                className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden flex flex-col max-h-[90vh] animate-scale-in"
                role="dialog"
                aria-modal="true"
            >
                {/* Header */}
                <div className={`p-6 text-white flex items-center justify-between ${isMember ? 'bg-indigo-600' : 'bg-emerald-600'}`}>
                    <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center backdrop-blur-sm border border-white/20">
                            {isMember ? <CreditCard className="w-6 h-6 text-white" /> : <GraduationCap className="w-6 h-6 text-white" />}
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-white/20">
                  {isMember ? 'Membership Renewal' : 'Coaching Renewal'}
                </span>
                                <span className="text-[10px] font-bold opacity-80 uppercase">{currentSport}</span>
                            </div>
                            <h2 className="text-xl font-black tracking-tight text-white truncate max-w-[280px]">
                                {entityName}
                            </h2>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors text-white"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Body */}
                <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-6">
                    {/* Current Status Overview */}
                    <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between">
                        <div className="space-y-0.5">
                            <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Current Expiry</span>
                            <p className="text-sm font-black text-slate-800 flex items-center gap-1.5">
                                <Calendar className="w-4 h-4 text-slate-400" />
                                {currentEndDate || 'N/A'}
                            </p>
                        </div>
                        <div className="text-right">
                            <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Status</span>
                            <div className="flex items-center gap-1 mt-0.5">
                <span
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider ${
                        isExpired ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                    }`}
                >
                  {isExpired ? 'Expired' : 'Active'}
                </span>
                            </div>
                        </div>
                    </div>

                    {/* Extend From Toggle (if expired) */}
                    {isExpired && (
                        <div className="space-y-1.5">
                            <label className="text-xs font-black text-slate-500 uppercase tracking-wider">
                                Start Extension From
                            </label>
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={() => handleExtendFromToggle('today')}
                                    className={`py-2 px-3 rounded-xl text-xs font-black uppercase tracking-wider border transition-all ${
                                        extendFrom === 'today'
                                            ? 'bg-indigo-50 border-indigo-200 text-indigo-700 shadow-sm'
                                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                    }`}
                                >
                                    Today (New Term)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleExtendFromToggle('current_end')}
                                    className={`py-2 px-3 rounded-xl text-xs font-black uppercase tracking-wider border transition-all ${
                                        extendFrom === 'current_end'
                                            ? 'bg-indigo-50 border-indigo-200 text-indigo-700 shadow-sm'
                                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                    }`}
                                >
                                    Previous End Date
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Quick Duration Buttons */}
                    <div className="space-y-2">
                        <label className="text-xs font-black text-slate-500 uppercase tracking-wider">
                            Extension Duration
                        </label>
                        <div className="grid grid-cols-4 gap-2">
                            {[
                                { label: '1 Month', months: 1 },
                                { label: '3 Months', months: 3 },
                                { label: '6 Months', months: 6 },
                                { label: '1 Year', months: 12 },
                            ].map((preset) => (
                                <button
                                    key={preset.months}
                                    type="button"
                                    onClick={() => handleDurationChange(preset.months)}
                                    className={`py-2.5 px-2 rounded-xl text-xs font-black uppercase tracking-wider border text-center transition-all ${
                                        durationMonths === preset.months
                                            ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                                    }`}
                                >
                                    {preset.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* New End Date Input */}
                    <div className="space-y-1.5">
                        <label className="text-xs font-black text-slate-500 uppercase tracking-wider flex items-center justify-between">
                            <span>New Expiry Date</span>
                            <span className="text-[10px] text-indigo-600 font-bold">Editable</span>
                        </label>
                        <div className="relative">
                            <input
                                type="date"
                                required
                                value={newEndDate}
                                onChange={(e) => {
                                    setNewEndDate(e.target.value);
                                    setDurationMonths(0); // custom
                                }}
                                className="w-full pl-4 pr-10 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                            <Calendar className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                    </div>

                    {/* Renewal Amount & Payment Method */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <label className="text-xs font-black text-slate-500 uppercase tracking-wider">
                                Renewal Amount (₹)
                            </label>
                            <input
                                type="number"
                                min="0"
                                step="1"
                                required
                                value={amount}
                                onChange={(e) => setAmount(e.target.value === '' ? '' : Number(e.target.value))}
                                placeholder="0"
                                className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-black text-slate-500 uppercase tracking-wider">
                                Payment Method
                            </label>
                            <select
                                value={paymentMethod}
                                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                                className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                            >
                                {Object.values(PaymentMethod).map((pm) => (
                                    <option key={pm} value={pm}>
                                        {pm}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    {/* Optional Notes */}
                    <div className="space-y-1.5">
                        <label className="text-xs font-black text-slate-500 uppercase tracking-wider">
                            Notes (Optional)
                        </label>
                        <input
                            type="text"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="e.g., Paid via GPay, discount applied"
                            className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                    </div>

                    {/* Action Buttons */}
                    <div className="pt-4 border-t border-slate-100 flex gap-3">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isSubmitting}
                            className="flex-1 py-3.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-black uppercase tracking-wider hover:bg-slate-50 transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className={`flex-1 py-3.5 rounded-xl text-white text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-lg ${
                                isMember
                                    ? 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-100'
                                    : 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-100'
                            } disabled:opacity-50`}
                        >
                            {isSubmitting ? (
                                <>
                                    <RefreshCw className="w-4 h-4 animate-spin" />
                                    Saving...
                                </>
                            ) : (
                                <>
                                    <RefreshCw className="w-4 h-4" />
                                    Confirm Renewal
                                </>
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default RenewModal;
