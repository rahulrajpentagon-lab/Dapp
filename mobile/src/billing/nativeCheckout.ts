export type RazorpayResult = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

export async function openRazorpayCheckout(options: {
  key: string;
  amount: number;
  currency: string;
  orderId: string;
  description: string;
  customer?: { name?: string; email?: string };
}): Promise<RazorpayResult> {
  const { default: RazorpayCheckout } = await import('react-native-razorpay');
  return RazorpayCheckout.open({
    key: options.key,
    amount: options.amount,
    currency: options.currency,
    name: 'Ixoya',
    description: options.description,
    order_id: options.orderId,
    prefill: {
      name: options.customer?.name,
      email: options.customer?.email,
    },
    theme: { color: '#ff2f78' },
  });
}

export async function openCashfreeCheckout(options: {
  paymentSessionId: string;
  orderId: string;
  environment: string;
}): Promise<string> {
  const [{ CFPaymentGatewayService }, { CFEnvironment, CFSession }] = await Promise.all([
    import('react-native-cashfree-pg-sdk'),
    import('cashfree-pg-api-contract'),
  ]);

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (complete: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      CFPaymentGatewayService.removeCallback();
      complete();
    };
    const timeout = setTimeout(() => {
      finish(() => reject(new Error('Cashfree checkout timed out.')));
    }, 5 * 60 * 1000);

    try {
      CFPaymentGatewayService.setCallback({
        onVerify: (verifiedOrderId) => {
          finish(() => {
            if (verifiedOrderId === options.orderId) resolve(verifiedOrderId);
            else reject(new Error('Cashfree returned a different order.'));
          });
        },
        onError: (error) => {
          finish(() => reject(new Error(error.getMessage() || 'Cashfree payment was not completed.')));
        },
      });

      const environment = options.environment.toLowerCase() === 'production'
        ? CFEnvironment.PRODUCTION
        : CFEnvironment.SANDBOX;
      const session = new CFSession(options.paymentSessionId, options.orderId, environment);
      CFPaymentGatewayService.doWebPayment(session);
    } catch (error) {
      finish(() => reject(error instanceof Error ? error : new Error('Could not open Cashfree checkout.')));
    }
  });
}
