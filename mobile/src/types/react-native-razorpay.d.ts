declare module 'react-native-razorpay' {
  export type RazorpayPaymentOptions = {
    key: string;
    amount: string | number;
    currency: string;
    name: string;
    description?: string;
    order_id: string;
    prefill?: { name?: string; email?: string; contact?: string };
    theme?: { color?: string };
  };

  export type RazorpayPaymentResult = {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  };

  const RazorpayCheckout: {
    open(options: RazorpayPaymentOptions): Promise<RazorpayPaymentResult>;
  };

  export default RazorpayCheckout;
}
