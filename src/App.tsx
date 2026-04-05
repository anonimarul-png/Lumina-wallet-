import React, { useEffect, useState, createContext, useContext } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom';
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut, 
  User as FirebaseUser 
} from 'firebase/auth';
import { 
  doc, 
  getDoc, 
  setDoc, 
  onSnapshot, 
  collection, 
  addDoc, 
  serverTimestamp,
  getDocFromServer,
  query,
  where
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { 
  Wallet, 
  ArrowLeftRight, 
  ArrowDownCircle, 
  ArrowUpCircle, 
  LogOut, 
  LayoutDashboard, 
  Coins,
  ChevronRight,
  CreditCard,
  Building2,
  Smartphone,
  History,
  TrendingUp,
  TrendingDown,
  Search,
  Plus
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from './lib/utils';
import axios from 'axios';

// --- Types ---
interface WalletBalances {
  [key: string]: number;
}

interface UserProfile {
  uid: string;
  email: string;
  balances: WalletBalances;
  createdAt: any;
  role: 'user' | 'admin';
}

interface Transaction {
  id?: string;
  uid: string;
  type: 'deposit' | 'withdraw' | 'swap';
  fromCoin?: string;
  toCoin?: string;
  amount: number;
  method?: string;
  status: 'pending' | 'completed' | 'failed';
  createdAt: any;
}

interface CryptoPrice {
  id: string;
  symbol: string;
  name: string;
  current_price: number;
  price_change_percentage_24h: number;
  image: string;
}

// --- Context ---
const AuthContext = createContext<{
  user: FirebaseUser | null;
  profile: UserProfile | null;
  loading: boolean;
  signIn: () => Promise<void>;
  logout: () => Promise<void>;
}>({
  user: null,
  profile: null,
  loading: true,
  signIn: async () => {},
  logout: async () => {},
});

const useAuth = () => useContext(AuthContext);

// --- Error Handling ---
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  // We don't throw here to avoid crashing the whole app, but we log it clearly
  return errInfo;
}

// --- Components ---

const LoadingScreen = () => (
  <div className="fixed inset-0 bg-white flex items-center justify-center z-50">
    <motion.div
      animate={{ scale: [1, 1.1, 1], rotate: [0, 180, 360] }}
      transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
      className="w-12 h-12 border-4 border-black border-t-transparent rounded-full"
    />
  </div>
);

const Navbar = () => {
  const { profile, logout } = useAuth();
  const location = useLocation();

  const navItems = [
    { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { path: '/swap', label: 'Swap', icon: ArrowLeftRight },
    { path: '/deposit', label: 'Deposit', icon: ArrowDownCircle },
    { path: '/withdraw', label: 'Withdraw', icon: ArrowUpCircle },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 md:top-0 md:bottom-auto bg-white/80 backdrop-blur-md border-t md:border-t-0 md:border-b border-gray-100 z-40 px-4 py-2 md:py-4">
      <div className="max-w-7xl mx-auto flex items-center justify-between">
        <div className="hidden md:flex items-center gap-2 font-bold text-xl tracking-tight">
          <div className="w-8 h-8 bg-black rounded-lg flex items-center justify-center text-white">
            <Wallet size={18} />
          </div>
          Lumina
        </div>
        
        <div className="flex flex-1 md:flex-none justify-around md:justify-center gap-1 md:gap-8">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return (
              <Link 
                key={item.path} 
                to={item.path}
                className={cn(
                  "flex flex-col md:flex-row items-center gap-1 md:gap-2 px-3 py-2 rounded-xl transition-all duration-200",
                  isActive ? "text-black bg-gray-50 md:bg-gray-100 font-medium" : "text-gray-400 hover:text-gray-600"
                )}
              >
                <Icon size={20} />
                <span className="text-[10px] md:text-sm">{item.label}</span>
              </Link>
            );
          })}
        </div>

        <div className="hidden md:flex items-center gap-4">
          <div className="text-right">
            <p className="text-xs text-gray-400 font-medium">{profile?.email}</p>
          </div>
          <button 
            onClick={logout}
            className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-500"
          >
            <LogOut size={20} />
          </button>
        </div>
      </div>
    </nav>
  );
};

const PageWrapper = ({ children }: { children: React.ReactNode }) => (
  <motion.div
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: -10 }}
    className="pt-4 pb-24 md:pt-24 md:pb-8 px-4 max-w-7xl mx-auto"
  >
    {children}
  </motion.div>
);

// --- Pages ---

const Landing = () => {
  const { signIn, user } = useAuth();
  if (user) return <Navigate to="/dashboard" />;

  return (
    <div className="min-h-screen bg-white flex flex-col items-center justify-center p-6 text-center">
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="max-w-md w-full space-y-8"
      >
        <div className="flex justify-center">
          <div className="w-16 h-16 bg-black rounded-2xl flex items-center justify-center text-white shadow-2xl shadow-black/10">
            <Wallet size={32} />
          </div>
        </div>
        
        <div className="space-y-2">
          <h1 className="text-4xl font-bold tracking-tight text-gray-900">Lumina Wallet</h1>
          <p className="text-gray-500 text-lg">The next generation of decentralized finance. Minimalist, secure, and lightning fast.</p>
        </div>

        <div className="pt-4">
          <button
            onClick={signIn}
            className="w-full bg-black text-white py-4 rounded-2xl font-semibold hover:bg-gray-900 transition-all active:scale-[0.98] shadow-lg shadow-black/5 flex items-center justify-center gap-3"
          >
            Get Started with Google
            <ChevronRight size={20} />
          </button>
          <p className="mt-4 text-xs text-gray-400">By continuing, you agree to our Terms of Service and Privacy Policy.</p>
        </div>
      </motion.div>

      <div className="mt-24 grid grid-cols-2 md:grid-cols-4 gap-8 max-w-4xl opacity-50">
        <div className="flex flex-col items-center gap-2">
          <div className="w-10 h-10 bg-gray-100 rounded-full flex items-center justify-center"><TrendingUp size={20} /></div>
          <span className="text-xs font-medium">Real-time Data</span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <div className="w-10 h-10 bg-gray-100 rounded-full flex items-center justify-center"><ArrowLeftRight size={20} /></div>
          <span className="text-xs font-medium">Instant Swaps</span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <div className="w-10 h-10 bg-gray-100 rounded-full flex items-center justify-center"><CreditCard size={20} /></div>
          <span className="text-xs font-medium">Local Payments</span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <div className="w-10 h-10 bg-gray-100 rounded-full flex items-center justify-center"><LayoutDashboard size={20} /></div>
          <span className="text-xs font-medium">Clean UI</span>
        </div>
      </div>
    </div>
  );
};

const Dashboard = () => {
  const { profile } = useAuth();
  const [prices, setPrices] = useState<CryptoPrice[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);

  useEffect(() => {
    const fetchPrices = async () => {
      try {
        const res = await axios.get('https://api.coingecko.com/api/v3/coins/markets', {
          params: {
            vs_currency: 'usd',
            ids: 'bitcoin,ethereum,tether,binancecoin,solana,cardano,ripple,polkadot',
            order: 'market_cap_desc',
            per_page: 8,
            page: 1,
            sparkline: false
          }
        });
        setPrices(res.data);
      } catch (e) {
        console.error("Price fetch error", e);
      }
    };

    fetchPrices();
    const interval = setInterval(fetchPrices, 30000);

    const q = query(collection(db, 'transactions'), where('uid', '==', profile?.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const txs = snapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() } as Transaction))
        .filter(tx => tx.uid === profile?.uid)
        .sort((a, b) => {
          const aSec = (a.createdAt?.seconds as number) || 0;
          const bSec = (b.createdAt?.seconds as number) || 0;
          return bSec - aSec;
        });
      setTransactions(txs.slice(0, 5));
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'transactions');
    });

    return () => {
      clearInterval(interval);
      unsubscribe();
    };
  }, [profile?.uid]);

  const totalBalance = Object.entries(profile?.balances || {}).reduce((acc, [symbol, amount]) => {
    const price = prices.find(p => p.symbol.toLowerCase() === symbol.toLowerCase())?.current_price || 1;
    return acc + ((amount as number) * price);
  }, 0);

  return (
    <PageWrapper>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-8">
          {/* Balance Card */}
          <div className="bg-black text-white p-8 rounded-[2rem] shadow-2xl shadow-black/10 relative overflow-hidden">
            <div className="relative z-10">
              <p className="text-gray-400 font-medium mb-1">Total Balance</p>
              <h2 className="text-5xl font-bold tracking-tight mb-8">
                ${totalBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </h2>
              <div className="flex gap-4">
                <Link to="/deposit" className="flex-1 bg-white text-black py-3 rounded-xl font-semibold flex items-center justify-center gap-2 hover:bg-gray-100 transition-colors">
                  <Plus size={18} /> Deposit
                </Link>
                <Link to="/withdraw" className="flex-1 bg-white/10 backdrop-blur-md text-white py-3 rounded-xl font-semibold flex items-center justify-center gap-2 hover:bg-white/20 transition-colors border border-white/10">
                  <ArrowUpCircle size={18} /> Withdraw
                </Link>
              </div>
            </div>
            {/* Decorative background element */}
            <div className="absolute -right-12 -top-12 w-48 h-48 bg-white/5 rounded-full blur-3xl" />
            <div className="absolute -left-12 -bottom-12 w-48 h-48 bg-white/5 rounded-full blur-3xl" />
          </div>

          {/* Asset List */}
          <div className="space-y-4">
            <div className="flex items-center justify-between px-2">
              <h3 className="font-bold text-xl">Your Assets</h3>
              <button className="text-sm text-gray-400 hover:text-black transition-colors font-medium">See all</button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Object.entries(profile?.balances || {}).map(([symbol, amount]) => {
                const coin = prices.find(p => p.symbol.toLowerCase() === symbol.toLowerCase());
                const value = (amount as number) * (coin?.current_price || 1);
                return (
                  <div key={symbol} className="bg-white border border-gray-100 p-5 rounded-2xl flex items-center justify-between hover:border-gray-200 transition-all hover:shadow-sm">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 bg-gray-50 rounded-xl flex items-center justify-center overflow-hidden">
                        {coin ? <img src={coin.image} alt={symbol} className="w-8 h-8" /> : <Coins className="text-gray-400" />}
                      </div>
                      <div>
                        <p className="font-bold uppercase">{symbol}</p>
                        <p className="text-sm text-gray-400">{amount.toLocaleString()} {symbol.toUpperCase()}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-bold">${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                      {coin && (
                        <p className={cn(
                          "text-xs font-medium",
                          coin.price_change_percentage_24h >= 0 ? "text-green-500" : "text-red-500"
                        )}>
                          {coin.price_change_percentage_24h >= 0 ? '+' : ''}{coin.price_change_percentage_24h.toFixed(2)}%
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sidebar */}
        <div className="space-y-8">
          {/* Market Trends */}
          <div className="bg-gray-50 p-6 rounded-[2rem] space-y-6">
            <h3 className="font-bold text-lg flex items-center gap-2">
              <TrendingUp size={20} className="text-gray-400" />
              Market Trends
            </h3>
            <div className="space-y-4">
              {prices.slice(0, 5).map(coin => (
                <div key={coin.id} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <img src={coin.image} alt={coin.name} className="w-6 h-6" />
                    <span className="font-medium text-sm">{coin.name}</span>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold">${coin.current_price.toLocaleString()}</p>
                    <p className={cn(
                      "text-[10px] font-bold",
                      coin.price_change_percentage_24h >= 0 ? "text-green-500" : "text-red-500"
                    )}>
                      {coin.price_change_percentage_24h >= 0 ? '+' : ''}{coin.price_change_percentage_24h.toFixed(2)}%
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Activity */}
          <div className="space-y-4">
            <h3 className="font-bold text-lg flex items-center gap-2 px-2">
              <History size={20} className="text-gray-400" />
              Recent Activity
            </h3>
            <div className="space-y-3">
              {transactions.length > 0 ? transactions.map(tx => (
                <div key={tx.id} className="flex items-center gap-4 p-3 hover:bg-gray-50 rounded-2xl transition-colors">
                  <div className={cn(
                    "w-10 h-10 rounded-xl flex items-center justify-center",
                    tx.type === 'deposit' ? "bg-green-50 text-green-600" : 
                    tx.type === 'withdraw' ? "bg-red-50 text-red-600" : "bg-blue-50 text-blue-600"
                  )}>
                    {tx.type === 'deposit' ? <ArrowDownCircle size={18} /> : 
                     tx.type === 'withdraw' ? <ArrowUpCircle size={18} /> : <ArrowLeftRight size={18} />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm capitalize">{tx.type}</p>
                    <p className="text-xs text-gray-400 truncate">
                      {tx.type === 'swap' ? `${tx.fromCoin} to ${tx.toCoin}` : tx.method || 'Direct'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-sm">
                      {tx.type === 'withdraw' ? '-' : '+'}{tx.amount.toLocaleString()} {tx.toCoin || tx.fromCoin || 'USDT'}
                    </p>
                    <p className="text-[10px] text-gray-400">
                      {tx.createdAt?.seconds ? new Date((tx.createdAt.seconds as number) * 1000).toLocaleDateString() : 'Just now'}
                    </p>
                  </div>
                </div>
              )) : (
                <div className="text-center py-8 text-gray-400 text-sm">No recent activity</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </PageWrapper>
  );
};

const Swap = () => {
  const { profile } = useAuth();
  const [prices, setPrices] = useState<CryptoPrice[]>([]);
  const [fromCoin, setFromCoin] = useState('usdt');
  const [toCoin, setToCoin] = useState('eth');
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    const fetchPrices = async () => {
      try {
        const res = await axios.get('https://api.coingecko.com/api/v3/coins/markets', {
          params: { vs_currency: 'usd', ids: 'bitcoin,ethereum,tether,binancecoin,solana', order: 'market_cap_desc' }
        });
        setPrices(res.data);
      } catch (e) { console.error(e); }
    };
    fetchPrices();
  }, []);

  const fromPrice = prices.find(p => p.symbol.toLowerCase() === fromCoin.toLowerCase())?.current_price || 1;
  const toPrice = prices.find(p => p.symbol.toLowerCase() === toCoin.toLowerCase())?.current_price || 1;
  const estimatedAmount = (parseFloat(amount) * fromPrice) / toPrice;

  const handleSwap = async () => {
    if (!amount || parseFloat(amount) <= 0) return;
    if ((profile?.balances[fromCoin] || 0) < parseFloat(amount)) {
      alert("Insufficient balance");
      return;
    }

    setLoading(true);
    try {
      const newBalances = { ...profile?.balances };
      newBalances[fromCoin] = (newBalances[fromCoin] || 0) - parseFloat(amount);
      newBalances[toCoin] = (newBalances[toCoin] || 0) + estimatedAmount;

      await setDoc(doc(db, 'users', profile!.uid), { balances: newBalances }, { merge: true });
      await addDoc(collection(db, 'transactions'), {
        uid: profile!.uid,
        type: 'swap',
        fromCoin,
        toCoin,
        amount: parseFloat(amount),
        status: 'completed',
        createdAt: serverTimestamp()
      });
      
      setSuccess(true);
      setAmount('');
      setTimeout(() => setSuccess(false), 3000);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <PageWrapper>
      <div className="max-w-xl mx-auto space-y-8">
        <div className="text-center space-y-2">
          <h2 className="text-3xl font-bold tracking-tight">Swap Assets</h2>
          <p className="text-gray-500">Exchange your crypto instantly with zero slippage.</p>
        </div>

        <div className="bg-white border border-gray-100 p-8 rounded-[2.5rem] shadow-xl shadow-black/5 space-y-6 relative">
          {success && (
            <motion.div 
              initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
              className="absolute inset-0 bg-white/90 backdrop-blur-sm z-10 flex flex-col items-center justify-center rounded-[2.5rem]"
            >
              <div className="w-16 h-16 bg-green-50 text-green-500 rounded-full flex items-center justify-center mb-4">
                <Plus size={32} className="rotate-45" />
              </div>
              <p className="font-bold text-xl">Swap Successful!</p>
            </motion.div>
          )}

          <div className="space-y-2">
            <div className="flex justify-between text-sm font-medium px-1">
              <span className="text-gray-400">From</span>
              <span className="text-gray-500">Balance: {profile?.balances[fromCoin]?.toLocaleString() || 0} {fromCoin.toUpperCase()}</span>
            </div>
            <div className="flex items-center gap-4 bg-gray-50 p-4 rounded-2xl border border-transparent focus-within:border-black transition-all">
              <select 
                value={fromCoin} 
                onChange={(e) => setFromCoin(e.target.value)}
                className="bg-transparent font-bold text-lg outline-none uppercase"
              >
                {['usdt', 'btc', 'eth', 'bnb', 'sol'].map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              <input 
                type="number" 
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="flex-1 bg-transparent text-right font-bold text-2xl outline-none"
              />
            </div>
          </div>

          <div className="flex justify-center -my-3 relative z-10">
            <button 
              onClick={() => {
                const temp = fromCoin;
                setFromCoin(toCoin);
                setToCoin(temp);
              }}
              className="w-12 h-12 bg-black text-white rounded-full flex items-center justify-center border-4 border-white hover:scale-110 transition-transform"
            >
              <ArrowLeftRight size={20} className="rotate-90" />
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-sm font-medium px-1">
              <span className="text-gray-400">To (Estimated)</span>
              <span className="text-gray-500">Balance: {profile?.balances[toCoin]?.toLocaleString() || 0} {toCoin.toUpperCase()}</span>
            </div>
            <div className="flex items-center gap-4 bg-gray-50 p-4 rounded-2xl border border-transparent">
              <select 
                value={toCoin} 
                onChange={(e) => setToCoin(e.target.value)}
                className="bg-transparent font-bold text-lg outline-none uppercase"
              >
                {['usdt', 'btc', 'eth', 'bnb', 'sol'].map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              <div className="flex-1 text-right font-bold text-2xl text-gray-400">
                {amount ? estimatedAmount.toLocaleString(undefined, { maximumFractionDigits: 6 }) : '0.00'}
              </div>
            </div>
          </div>

          <div className="bg-gray-50 p-4 rounded-2xl space-y-2">
            <div className="flex justify-between text-xs font-medium">
              <span className="text-gray-400">Exchange Rate</span>
              <span className="text-gray-600">1 {fromCoin.toUpperCase()} = {(fromPrice/toPrice).toFixed(6)} {toCoin.toUpperCase()}</span>
            </div>
            <div className="flex justify-between text-xs font-medium">
              <span className="text-gray-400">Network Fee</span>
              <span className="text-green-500">Free</span>
            </div>
          </div>

          <button
            onClick={handleSwap}
            disabled={loading || !amount}
            className="w-full bg-black text-white py-4 rounded-2xl font-bold hover:bg-gray-900 transition-all active:scale-[0.98] disabled:opacity-50"
          >
            {loading ? 'Processing...' : 'Confirm Swap'}
          </button>
        </div>
      </div>
    </PageWrapper>
  );
};

const Deposit = () => {
  const { profile } = useAuth();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const methods = [
    { id: 'dana', name: 'DANA', icon: Smartphone, color: 'bg-blue-50 text-blue-600' },
    { id: 'gopay', name: 'GoPay', icon: CreditCard, color: 'bg-green-50 text-green-600' },
    { id: 'indomaret', name: 'Indomaret', icon: Building2, color: 'bg-red-50 text-red-600' },
  ];

  const handleDeposit = async () => {
    if (!amount || !method) return;
    setLoading(true);
    try {
      const newBalances = { ...profile?.balances };
      newBalances['usdt'] = (newBalances['usdt'] || 0) + parseFloat(amount);

      await setDoc(doc(db, 'users', profile!.uid), { balances: newBalances }, { merge: true });
      await addDoc(collection(db, 'transactions'), {
        uid: profile!.uid,
        type: 'deposit',
        amount: parseFloat(amount),
        method,
        status: 'completed',
        createdAt: serverTimestamp()
      });
      
      setSuccess(true);
      setAmount('');
      setMethod('');
      setTimeout(() => setSuccess(false), 3000);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  return (
    <PageWrapper>
      <div className="max-w-xl mx-auto space-y-8">
        <div className="text-center space-y-2">
          <h2 className="text-3xl font-bold tracking-tight">Deposit Funds</h2>
          <p className="text-gray-500">Top up your wallet using local payment methods.</p>
        </div>

        <div className="bg-white border border-gray-100 p-8 rounded-[2.5rem] shadow-xl shadow-black/5 space-y-8 relative">
          {success && (
            <motion.div 
              initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
              className="absolute inset-0 bg-white/90 backdrop-blur-sm z-10 flex flex-col items-center justify-center rounded-[2.5rem]"
            >
              <div className="w-16 h-16 bg-green-50 text-green-500 rounded-full flex items-center justify-center mb-4">
                <ArrowDownCircle size={32} />
              </div>
              <p className="font-bold text-xl">Deposit Successful!</p>
            </motion.div>
          )}

          <div className="space-y-4">
            <label className="text-sm font-bold text-gray-400 px-1">Select Method</label>
            <div className="grid grid-cols-1 gap-3">
              {methods.map(m => (
                <button
                  key={m.id}
                  onClick={() => setMethod(m.id)}
                  className={cn(
                    "flex items-center gap-4 p-4 rounded-2xl border-2 transition-all",
                    method === m.id ? "border-black bg-gray-50" : "border-transparent bg-gray-50/50 hover:bg-gray-50"
                  )}
                >
                  <div className={cn("w-12 h-12 rounded-xl flex items-center justify-center", m.color)}>
                    <m.icon size={24} />
                  </div>
                  <span className="font-bold text-lg">{m.name}</span>
                  {method === m.id && <div className="ml-auto w-3 h-3 bg-black rounded-full" />}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <label className="text-sm font-bold text-gray-400 px-1">Amount (USDT)</label>
            <div className="bg-gray-50 p-6 rounded-2xl border border-transparent focus-within:border-black transition-all">
              <input 
                type="number" 
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full bg-transparent text-center font-bold text-4xl outline-none"
              />
            </div>
          </div>

          <button
            onClick={handleDeposit}
            disabled={loading || !amount || !method}
            className="w-full bg-black text-white py-4 rounded-2xl font-bold hover:bg-gray-900 transition-all active:scale-[0.98] disabled:opacity-50"
          >
            {loading ? 'Processing...' : 'Confirm Deposit'}
          </button>
        </div>
      </div>
    </PageWrapper>
  );
};

const Withdraw = () => {
  const { profile } = useAuth();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const methods = [
    { id: 'dana', name: 'DANA', icon: Smartphone, color: 'bg-blue-50 text-blue-600' },
    { id: 'gopay', name: 'GoPay', icon: CreditCard, color: 'bg-green-50 text-green-600' },
    { id: 'paypal', name: 'PayPal', icon: CreditCard, color: 'bg-indigo-50 text-indigo-600' },
  ];

  const handleWithdraw = async () => {
    if (!amount || !method) return;
    if ((profile?.balances['usdt'] || 0) < parseFloat(amount)) {
      alert("Insufficient USDT balance");
      return;
    }

    setLoading(true);
    try {
      const newBalances = { ...profile?.balances };
      newBalances['usdt'] = (newBalances['usdt'] || 0) - parseFloat(amount);

      await setDoc(doc(db, 'users', profile!.uid), { balances: newBalances }, { merge: true });
      await addDoc(collection(db, 'transactions'), {
        uid: profile!.uid,
        type: 'withdraw',
        amount: parseFloat(amount),
        method,
        status: 'completed',
        createdAt: serverTimestamp()
      });
      
      setSuccess(true);
      setAmount('');
      setMethod('');
      setTimeout(() => setSuccess(false), 3000);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  return (
    <PageWrapper>
      <div className="max-w-xl mx-auto space-y-8">
        <div className="text-center space-y-2">
          <h2 className="text-3xl font-bold tracking-tight">Withdraw Funds</h2>
          <p className="text-gray-500">Convert your crypto to local currency instantly.</p>
        </div>

        <div className="bg-white border border-gray-100 p-8 rounded-[2.5rem] shadow-xl shadow-black/5 space-y-8 relative">
          {success && (
            <motion.div 
              initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
              className="absolute inset-0 bg-white/90 backdrop-blur-sm z-10 flex flex-col items-center justify-center rounded-[2.5rem]"
            >
              <div className="w-16 h-16 bg-red-50 text-red-500 rounded-full flex items-center justify-center mb-4">
                <ArrowUpCircle size={32} />
              </div>
              <p className="font-bold text-xl">Withdrawal Successful!</p>
            </motion.div>
          )}

          <div className="space-y-4">
            <div className="flex justify-between px-1">
              <label className="text-sm font-bold text-gray-400">Select Method</label>
              <span className="text-xs text-gray-400 font-medium">Available: {profile?.balances['usdt']?.toLocaleString() || 0} USDT</span>
            </div>
            <div className="grid grid-cols-1 gap-3">
              {methods.map(m => (
                <button
                  key={m.id}
                  onClick={() => setMethod(m.id)}
                  className={cn(
                    "flex items-center gap-4 p-4 rounded-2xl border-2 transition-all",
                    method === m.id ? "border-black bg-gray-50" : "border-transparent bg-gray-50/50 hover:bg-gray-50"
                  )}
                >
                  <div className={cn("w-12 h-12 rounded-xl flex items-center justify-center", m.color)}>
                    <m.icon size={24} />
                  </div>
                  <span className="font-bold text-lg">{m.name}</span>
                  {method === m.id && <div className="ml-auto w-3 h-3 bg-black rounded-full" />}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <label className="text-sm font-bold text-gray-400 px-1">Amount (USDT)</label>
            <div className="bg-gray-50 p-6 rounded-2xl border border-transparent focus-within:border-black transition-all">
              <input 
                type="number" 
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full bg-transparent text-center font-bold text-4xl outline-none"
              />
            </div>
          </div>

          <button
            onClick={handleWithdraw}
            disabled={loading || !amount || !method}
            className="w-full bg-black text-white py-4 rounded-2xl font-bold hover:bg-gray-900 transition-all active:scale-[0.98] disabled:opacity-50"
          >
            {loading ? 'Processing...' : 'Confirm Withdrawal'}
          </button>
        </div>
      </div>
    </PageWrapper>
  );
};

// --- Auth Provider ---

const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        const docRef = doc(db, 'users', u.uid);
        const docSnap = await getDoc(docRef);
        
        if (!docSnap.exists()) {
          const newProfile: UserProfile = {
            uid: u.uid,
            email: u.email || '',
            balances: { usdt: 100, btc: 0, eth: 0, bnb: 0, sol: 0 },
            createdAt: serverTimestamp(),
            role: 'user'
          };
          await setDoc(docRef, newProfile);
          setProfile(newProfile);
        } else {
          setProfile(docSnap.data() as UserProfile);
          // Listen for profile changes
          onSnapshot(docRef, (snap) => {
            setProfile(snap.data() as UserProfile);
          }, (error) => {
            handleFirestoreError(error, OperationType.GET, `users/${u.uid}`);
          });
        }
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  const signIn = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (e: any) {
      console.error(e);
      alert(`Login Error: ${e.message || 'Unknown error'}. \n\nIf you are using a custom domain, make sure to add it to "Authorized domains" in the Firebase Console.`);
    }
  };

  const logout = async () => {
    try {
      await signOut(auth);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <AuthContext.Provider value={{ user, profile, loading, signIn, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

// --- Main App ---

export default function App() {
  return (
    <AuthProvider>
      <Router>
        <div className="min-h-screen bg-white font-sans text-black selection:bg-black selection:text-white">
          <AuthContent />
        </div>
      </Router>
    </AuthProvider>
  );
}

function AuthContent() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingScreen />;

  return (
    <>
      {user && <Navbar />}
      <AnimatePresence mode="wait">
        <Routes location={location}>
          <Route path="/" element={<Landing />} />
          <Route path="/dashboard" element={user ? <Dashboard /> : <Navigate to="/" />} />
          <Route path="/swap" element={user ? <Swap /> : <Navigate to="/" />} />
          <Route path="/deposit" element={user ? <Deposit /> : <Navigate to="/" />} />
          <Route path="/withdraw" element={user ? <Withdraw /> : <Navigate to="/" />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </AnimatePresence>
    </>
  );
}
