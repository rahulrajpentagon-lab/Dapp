const nativeCheckoutUnavailable = async (): Promise<never> => {
  throw new Error('Hosted checkout is required in the browser.');
};

export const openCashfreeCheckout = nativeCheckoutUnavailable;
export const openRazorpayCheckout = nativeCheckoutUnavailable;
