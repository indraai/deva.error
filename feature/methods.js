"use strict";
// Error Deva Feature Methods
// Copyright ©2000-2026 Quinn Michaels; All rights reserved.  
// Owner Signature Required For Lawful Use.  
// Distributed under VLA:39379833078939560902 LICENSE.md
// Sunday, November 29, 2026 - 10:14:54 AM PST

export default {
	async error(packet) {
		const error = await this.methods.sign('error', 'default', packet);
		return error;
	}
};
