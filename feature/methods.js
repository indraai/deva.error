"use strict";
// Error Deva Feature Methods
// Copyright ©2000-2026 Quinn Michaels; All rights reserved.  
// Owner Signature Required For Lawful Use.  
// Distributed under VLA:58358091578087161518 LICENSE.md
// Wednesday, December 2, 2026 - 11:34:23 AM PST

export default {
	async error(packet) {
		const error = await this.methods.sign('error', 'default', packet);
		return error;
	}
};
